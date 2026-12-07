document.addEventListener('DOMContentLoaded', () => {
    const STORAGE_KEY = 'expenses';
    const storageNotice = document.getElementById('storageNotice');
    const form = document.getElementById('expenseForm');
    const tableBody = document.querySelector('#expenseTable tbody');
    const categoryFilter = document.getElementById('categoryFilter');
    const categoryInput = document.getElementById('category');
    const searchInput = document.getElementById('searchInput');
    const totalSummary = document.getElementById('totalSummary');
    const totalSpent = document.getElementById('totalSpent');
    const topCategory = document.getElementById('topCategory');
    const entryCount = document.getElementById('entryCount');
    const visibleCount = document.getElementById('visibleCount');
    const emptyState = document.getElementById('emptyState');
    const categoryBreakdownBar = document.getElementById('categoryBreakdownBar');
    const darkModeToggle = document.getElementById('darkModeToggle');
    const categoryNames = {
        food: 'Food',
        transport: 'Transport',
        travel: 'Travel',
        bills: 'Bills',
        shopping: 'Shopping',
        entertainment: 'Entertainment'
    };
    const money = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });

    function showStorageNotice(message) {
        storageNotice.textContent = message;
        storageNotice.hidden = false;
    }

    function clearStorageNotice() {
        storageNotice.textContent = '';
        storageNotice.hidden = true;
    }

    function loadExpenses() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored === null) return [];

            const parsed = JSON.parse(stored);
            if (!Array.isArray(parsed)) {
                throw new TypeError('Expected the saved expenses to be an array.');
            }

            const usedIds = new Set();
            let generatedId = 1;
            let skippedCount = 0;
            const loaded = [];

            parsed.forEach(expense => {
                if (!expense || typeof expense !== 'object') {
                    skippedCount += 1;
                    return;
                }

                const amount = Number(expense.amount);
                const category = String(expense.category || '').trim();
                const date = String(expense.date || '');
                if (!Number.isFinite(amount) || amount < 0 || !category || !date) {
                    skippedCount += 1;
                    return;
                }

                let id = Number(expense.id);
                if (!Number.isSafeInteger(id) || id < 0 || usedIds.has(id)) {
                    while (usedIds.has(generatedId)) generatedId += 1;
                    id = generatedId;
                    generatedId += 1;
                }
                usedIds.add(id);
                loaded.push({
                    id,
                    date,
                    category,
                    description: String(expense.description || ''),
                    amount
                });
            });

            if (skippedCount > 0) {
                showStorageNotice(`${skippedCount} invalid saved expense${skippedCount === 1 ? ' was' : 's were'} skipped.`);
            }
            return loaded;
        } catch (error) {
            console.error('Unable to load expenses from localStorage.', error);
            showStorageNotice('Saved expenses could not be loaded. Check browser storage and reload the page.');
            return [];
        }
    }

    let expenses = loadExpenses();
    let nextExpenseId = expenses.reduce((maxId, expense) => Math.max(maxId, expense.id), 0) + 1;

    function saveExpenses(nextExpenses) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(nextExpenses));
            clearStorageNotice();
            return true;
        } catch (error) {
            console.error('Unable to save expenses to localStorage.', error);
            showStorageNotice('Your change could not be saved. Check available browser storage and try again.');
            return false;
        }
    }

    function formatCurrency(amount) {
        return money.format(Number.isFinite(amount) ? amount : 0);
    }

    function categoryLabel(category) {
        return categoryNames[category.toLowerCase()] || category;
    }

    function syncCategoryOptions() {
        const categorySelects = [categoryFilter, categoryInput];
        categorySelects.forEach(select => {
            const selectedValue = select.value;
            select.querySelectorAll('option[data-generated="true"]').forEach(option => option.remove());

            const existing = new Set(Array.from(select.options, option => option.value));
            const categories = Array.from(new Set(expenses.map(expense => expense.category)));
            categories.forEach(category => {
                if (existing.has(category)) return;
                const option = document.createElement('option');
                option.value = category;
                option.textContent = categoryLabel(category);
                option.dataset.generated = 'true';
                select.appendChild(option);
            });

            if (Array.from(select.options).some(option => option.value === selectedValue)) {
                select.value = selectedValue;
            } else if (select === categoryFilter) {
                select.value = 'all';
            }
        });
    }

    function displayExpenses() {
        syncCategoryOptions();
        tableBody.replaceChildren();
        const searchTerm = searchInput.value.trim().toLowerCase();
        const filteredExpenses = expenses.filter(expense => {
            const matchesCategory = categoryFilter.value === 'all' || expense.category === categoryFilter.value;
            const name = categoryLabel(expense.category);
            const localizedName = window.pennywiseI18n.translate(name);
            const matchesSearch = `${expense.description} ${name} ${localizedName} ${expense.date}`.toLowerCase().includes(searchTerm);
            return matchesCategory && matchesSearch;
        });

        filteredExpenses.forEach(expense => {
            const row = document.createElement('tr');
            const dateCell = document.createElement('td');
            dateCell.textContent = expense.date;

            const categoryCell = document.createElement('td');
            const categoryBadge = document.createElement('span');
            categoryBadge.className = `category-pill category-${expense.category}`;
            categoryBadge.textContent = categoryLabel(expense.category);
            categoryCell.appendChild(categoryBadge);

            const descriptionCell = document.createElement('td');
            descriptionCell.textContent = expense.description || '—';

            const amountCell = document.createElement('td');
            amountCell.className = 'amount-cell';
            amountCell.textContent = formatCurrency(expense.amount);

            const actionCell = document.createElement('td');
            actionCell.className = 'action-cell';
            const deleteButton = document.createElement('button');
            deleteButton.type = 'button';
            deleteButton.className = 'delete-button';
            deleteButton.dataset.expenseId = String(expense.id);
            deleteButton.setAttribute('aria-label', `Delete ${expense.description || 'expense'}`);
            deleteButton.textContent = '×';
            actionCell.appendChild(deleteButton);

            row.append(dateCell, categoryCell, descriptionCell, amountCell, actionCell);
            tableBody.appendChild(row);
        });
        visibleCount.textContent = `${filteredExpenses.length} ${filteredExpenses.length === 1 ? 'entry' : 'entries'}`;
        emptyState.hidden = filteredExpenses.length !== 0;
        updateSummary();
    }

    function updateSummary() {
        totalSummary.replaceChildren();
        categoryBreakdownBar.replaceChildren();
        const categoryTotals = expenses.reduce((totals, expense) => {
            totals[expense.category] = (totals[expense.category] || 0) + expense.amount;
            return totals;
        }, {});
        const total = expenses.reduce((sum, expense) => sum + expense.amount, 0);
        const topEntry = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0];

        totalSpent.textContent = formatCurrency(total);
        topCategory.textContent = topEntry ? categoryLabel(topEntry[0]) : '—';
        entryCount.textContent = String(expenses.length);

        const sortedCategories = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
        if (sortedCategories.length === 0) {
            const emptyMessage = document.createElement('p');
            emptyMessage.className = 'summary-empty';
            emptyMessage.textContent = 'Your category totals will appear here.';
            totalSummary.appendChild(emptyMessage);
            categoryBreakdownBar.setAttribute('aria-label', 'No expenses to display in category breakdown');
            return;
        }

        categoryBreakdownBar.setAttribute('aria-label', `Category spending breakdown, total ${formatCurrency(total)}`);
        sortedCategories.forEach(([category, categoryTotal]) => {
            const share = total > 0 ? (categoryTotal / total) * 100 : 0;
            const segment = document.createElement('span');
            segment.className = `breakdown-segment category-${category}`;
            segment.style.width = `${share}%`;
            segment.setAttribute('aria-hidden', 'true');
            categoryBreakdownBar.appendChild(segment);

            const row = document.createElement('div');
            row.className = 'summary-row';
            const name = document.createElement('span');
            name.className = 'summary-category';
            const dot = document.createElement('span');
            dot.className = `summary-dot category-${category}`;
            dot.setAttribute('aria-hidden', 'true');
            const label = document.createElement('span');
            label.textContent = categoryLabel(category);
            name.append(dot, label);
            const amount = document.createElement('span');
            amount.className = 'summary-amount';
            amount.append(document.createTextNode(formatCurrency(categoryTotal)));
            const percentage = document.createElement('span');
            percentage.className = 'summary-share';
            percentage.textContent = `${share.toFixed(1)}%`;
            amount.appendChild(percentage);
            row.append(name, amount);
            totalSummary.appendChild(row);
        });
    }

    function localDateString() {
        const now = new Date();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        return `${now.getFullYear()}-${month}-${day}`;
    }

    function updateThemeToggle(isLightMode) {
        document.body.classList.toggle('light-mode', isLightMode);
        darkModeToggle.setAttribute('aria-pressed', String(!isLightMode));
        darkModeToggle.setAttribute('aria-label', `Switch to ${isLightMode ? 'dark' : 'light'} mode`);
        darkModeToggle.querySelector('.theme-toggle-label').textContent = isLightMode ? 'Dark mode' : 'Light mode';
        darkModeToggle.querySelector('.theme-toggle-icon').textContent = isLightMode ? '☾' : '☼';
    }

    try {
        updateThemeToggle(localStorage.getItem('pennywiseTheme') === 'light');
    } catch (error) {
        console.error('Unable to load the saved theme from localStorage.', error);
        showStorageNotice('The saved theme preference could not be loaded.');
        updateThemeToggle(false);
    }

    darkModeToggle.addEventListener('click', () => {
        const isLightMode = document.body.classList.toggle('light-mode');
        updateThemeToggle(isLightMode);
        try {
            localStorage.setItem('pennywiseTheme', isLightMode ? 'light' : 'dark');
        } catch (error) {
            console.error('Unable to save the theme to localStorage.', error);
            showStorageNotice('The theme preference could not be saved.');
        }
    });

    tableBody.addEventListener('click', event => {
        const deleteButton = event.target instanceof Element ? event.target.closest('.delete-button') : null;
        if (!deleteButton) return;

        const expenseId = Number(deleteButton.dataset.expenseId);
        const nextExpenses = expenses.filter(expense => expense.id !== expenseId);
        if (nextExpenses.length === expenses.length) return;
        if (saveExpenses(nextExpenses)) {
            expenses = nextExpenses;
            displayExpenses();
        }
    });

    form.addEventListener('submit', event => {
        event.preventDefault();
        const amount = Number(document.getElementById('amount').value);
        if (!Number.isFinite(amount) || amount < 0) {
            showStorageNotice('Enter a valid expense amount.');
            return;
        }
        const category = categoryInput.value;
        const date = document.getElementById('date').value || localDateString();
        const description = document.getElementById('description').value.trim();
        const expense = { id: nextExpenseId, date, category, description, amount };
        const nextExpenses = [...expenses, expense];
        if (saveExpenses(nextExpenses)) {
            expenses = nextExpenses;
            nextExpenseId += 1;
            displayExpenses();
            form.reset();
            document.getElementById('date').value = localDateString();
        }
    });

    categoryFilter.addEventListener('change', displayExpenses);
    searchInput.addEventListener('input', displayExpenses);

    window.addEventListener('storage', event => {
        if (event.key !== STORAGE_KEY && event.key !== null) return;
        expenses = loadExpenses();
        nextExpenseId = expenses.reduce((maxId, expense) => Math.max(maxId, expense.id), 0) + 1;
        displayExpenses();
    });

    document.getElementById('date').value = localDateString();
    displayExpenses();
});
