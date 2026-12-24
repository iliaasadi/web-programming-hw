const auth = document.querySelector('#auth');
const dashboard = document.querySelector('#dashboard');
const mockNote = document.querySelector('#mock-note');
const loginForm = document.querySelector('#login-form');
const registerForm = document.querySelector('#register-form');
const logoutButton = document.querySelector('#logout');
const monitorForm = document.querySelector('#monitor-form');
const urlsList = document.querySelector('#urls-list');
const refreshButton = document.querySelector('#refresh-urls');
const cancelButton = document.querySelector('#cancel-edit');
const reportsForm = document.querySelector('#reports-form');
const reportUrl = document.querySelector('#report-url');
const reportDate = document.querySelector('#report-date');
const statisticsData = document.querySelector('#statistics-data');
const statisticsChart = document.querySelector('#statistics-chart');
const alertsList = document.querySelector('#alerts-list');
const number = new Intl.NumberFormat('fa-IR');
const utcTime = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const statusNames = new Map([
    ['up', 'در دسترس'],
    ['down', 'خارج از دسترس'],
    ['pending', 'در انتظار بررسی'],
]);

const apiBase = readApiBase();
const usesMockAddress = ['http://localhost:4010', 'http://127.0.0.1:4010'].includes(apiBase);
let session = null;
let monitors = [];
let editingId = null;
let loadingUrls = false;
let savingUrl = false;
let reportVersion = 0;

// گزینهٔ api در نشانی صفحه می‌تواند شامل پیشوندی مثل /api باشد.
function readApiBase() {
    const value = new URLSearchParams(location.search).get('api') ?? 'http://localhost:4010';
    try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
            return null;
        }
        return url.href.replace(/\/+$/, '');
    } catch {
        return null;
    }
}

function message(id, text = '', kind = '') {
    const element = document.getElementById(id);
    element.textContent = text;
    element.classList.toggle('error', kind === 'error');
    element.classList.toggle('success', kind === 'success');
}

// توکن همان رشتهٔ دریافتی است و فقط برای مسیرهای محافظت‌شده ارسال می‌شود.
async function request(path, { method = 'GET', body, account } = {}) {
    const headers = { Accept: 'application/json' };
    if (account) {
        headers.Authorization = `Bearer ${account.token}`;
    }
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let response;
    let data;
    try {
        response = await fetch(apiBase + path, {
            method, headers, body: JSON.stringify(body), signal: controller.signal,
        });
        if (response.status === 401 && account && account === session) {
            endSession('نشست به پایان رسید. دوباره وارد شوید.');
        }
        try {
            data = await response.json();
        } catch (error) {
            if (controller.signal.aborted || !(error instanceof SyntaxError)) {
                throw error;
            }
        }
    } catch (error) {
        if (controller.signal.aborted) {
            throw new Error('سرور در زمان تعیین‌شده پاسخ نداد.');
        }
        throw new Error('ارتباط با سرور برقرار نشد. آدرس و وضعیت سرور را بررسی کنید.');
    } finally {
        clearTimeout(timeout);
    }

    if (!response.ok) {
        throw new Error(errorMessage(response.status, data?.code, path));
    }
    if (data === undefined || data === null) {
        throw new Error('پاسخ سرور قابل خواندن نیست.');
    }
    return data;
}

// پیام‌ها بر اساس کد قرارداد هستند تا متن انگلیسی پاسخ وارد رابط نشود.
function errorMessage(status, code, path) {
    if (status === 401 && path === '/login') return 'نام کاربری یا گذرواژه درست نیست.';
    if (status === 401) return 'دوباره وارد حساب شوید.';
    if (status === 404) return 'آدرس در سرور پیدا نشد. فهرست را دوباره دریافت کنید.';
    if (status === 409 && path === '/users') return 'این نام کاربری قبلاً ثبت شده است.';
    if (status === 409 && (code === 'url_limit_reached' || path === '/urls')) return 'حداکثر ۲۰ آدرس می‌توان ثبت کرد.';
    if (status === 400) return 'سرور داده‌های واردشده را نپذیرفت. ورودی‌ها را بررسی کنید.';
    if (status === 415) return 'سرور قالب درخواست را نپذیرفت.';
    if (status >= 500) return 'سرور با خطا روبه‌رو شد. دوباره تلاش کنید.';
    return `درخواست انجام نشد (HTTP ${status}).`;
}

function setAuthBusy(busy) {
    loginForm.querySelector('fieldset').disabled = busy;
    registerForm.querySelector('fieldset').disabled = busy;
}

// هر دو فرم از محدودیت یکسان نام کاربری و گذرواژه استفاده می‌کنند.
async function submitAuth(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const registering = form === registerForm;
    const messageId = registering ? 'register-message' : 'login-message';
    const usernameInput = form.elements.username;
    const passwordInput = form.elements.password;
    const username = usernameInput.value;
    const password = passwordInput.value;

    if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
        message(messageId, 'نام کاربری باید ۳ تا ۳۲ حرف انگلیسی، عدد یا زیرخط داشته باشد.', 'error');
        usernameInput.focus();
        return;
    }
    const passwordLength = Array.from(password).length;
    if (passwordLength < 8 || passwordLength > 64) {
        message(messageId, 'گذرواژه باید بین ۸ تا ۶۴ کاراکتر باشد.', 'error');
        passwordInput.focus();
        return;
    }

    setAuthBusy(true);
    message(messageId, registering ? 'در حال ثبت‌نام…' : 'در حال ورود…');
    try {
        const result = await request(registering ? '/users' : '/login', {
            method: 'POST', body: { username, password },
        });
        if (registering) {
            loginForm.elements.username.value = result.username;
            message(messageId, `حساب «${result.username}» با شناسهٔ ${number.format(result.id)} ثبت شد. حالا وارد شوید.`, 'success');
        } else {
            if (typeof result.access_token !== 'string' || !result.access_token.trim()) {
                throw new Error('سرور توکن ورود را برنگرداند.');
            }
            startSession(result.access_token);
        }
    } catch (error) {
        message(messageId, error.message, 'error');
    } finally {
        passwordInput.value = '';
        if (!session) {
            setAuthBusy(false);
        }
    }
}

function startSession(token) {
    session = { token };
    reportDate.value = new Date().toISOString().slice(0, 10);
    dashboard.hidden = false;
    auth.hidden = true;
    mockNote.hidden = true;
    logoutButton.hidden = false;
    document.querySelector('#urls-title').focus();
    syncReportOptions();
    void refreshUrls();
}

// نتیجهٔ درخواست‌های باقی‌مانده با مقایسهٔ شیء نشست کنار گذاشته می‌شود.
function endSession(text) {
    session = null;
    monitors = [];
    loadingUrls = false;
    savingUrl = false;
    reportVersion += 1;
    urlsList.replaceChildren();
    clearEditor();
    updateMonitorControls();
    syncReportOptions();
    message('urls-message');
    loginForm.reset();
    registerForm.reset();
    message('register-message');
    setAuthBusy(false);
    dashboard.hidden = true;
    logoutButton.hidden = true;
    auth.hidden = false;
    mockNote.hidden = !usesMockAddress;
    message('login-message', text);
    document.querySelector('#login-title').focus();
}

function formatTime(value) {
    const date = new Date(value);
    return utcTime.format(date);
}

function renderMonitors() {
    const template = document.querySelector('#monitor-template');
    const cards = monitors.map(entry => {
        const card = template.content.firstElementChild.cloneNode(true);
        const status = card.querySelector('.status');
        card.querySelector('.monitor-address').textContent = entry.url;
        status.textContent = statusNames.get(entry.status) ?? 'نامشخص';
        if (statusNames.has(entry.status)) status.classList.add(entry.status);
        card.querySelector('.interval').textContent = `${number.format(entry.interval_seconds)} ثانیه`;
        card.querySelector('.threshold').textContent = number.format(entry.failure_threshold);
        card.querySelector('.last-check').textContent = entry.last_checked_at
            ? formatTime(entry.last_checked_at) : 'هنوز بررسی نشده';
        card.querySelector('.last-status').textContent = entry.last_status_code ?? '—';
        card.querySelector('.failures').textContent = number.format(entry.consecutive_failures);
        const edit = card.querySelector('.edit-monitor');
        edit.setAttribute('aria-label', `ویرایش تنظیمات ${entry.url}`);
        edit.addEventListener('click', () => editMonitor(entry));
        return card;
    });
    urlsList.replaceChildren(...cards);
    updateMonitorControls();
    syncReportOptions();
}

function updateMonitorControls() {
    const busy = loadingUrls || savingUrl;
    refreshButton.disabled = busy;
    monitorForm.querySelector('fieldset').disabled = busy;
    for (const button of urlsList.querySelectorAll('button')) {
        button.disabled = busy;
    }
}

async function refreshUrls() {
    const account = session;
    if (!account || loadingUrls || savingUrl) return;

    loadingUrls = true;
    updateMonitorControls();
    message('urls-message', 'در حال دریافت فهرست…');
    try {
        const entries = await request('/urls', { account });
        if (account !== session) return;
        monitors = entries;
        if (editingId !== null) clearEditor();
        renderMonitors();
        message('urls-message', monitors.length ? '' : 'هنوز آدرسی ثبت نشده است.');
    } catch (error) {
        if (account === session) message('urls-message', error.message, 'error');
    } finally {
        if (account === session) {
            loadingUrls = false;
            updateMonitorControls();
        }
    }
}

function editMonitor(entry) {
    editingId = entry.id;
    monitorForm.elements.url.value = entry.url;
    monitorForm.elements.url.readOnly = true;
    monitorForm.elements.interval_seconds.value = entry.interval_seconds;
    monitorForm.elements.failure_threshold.value = entry.failure_threshold;
    document.querySelector('#monitor-legend').textContent = 'ویرایش بازه و آستانه';
    document.querySelector('#save-monitor').textContent = 'ذخیرهٔ تغییرات';
    cancelButton.hidden = false;
    message('monitor-message');
    monitorForm.elements.interval_seconds.focus();
}

function clearEditor() {
    editingId = null;
    monitorForm.reset();
    monitorForm.elements.url.readOnly = false;
    document.querySelector('#monitor-legend').textContent = 'ثبت آدرس جدید';
    document.querySelector('#save-monitor').textContent = 'ثبت آدرس';
    cancelButton.hidden = true;
    message('monitor-message');
}

function isMonitorUrl(value) {
    if (value.length > 2048 || !/^https?:\/\/[^\s]+$/.test(value)) return false;
    try {
        return Boolean(new URL(value).hostname);
    } catch {
        return false;
    }
}

// PATCH تنها دو تنظیم قابل ویرایش را می‌فرستد.
async function saveMonitor(event) {
    event.preventDefault();
    const account = session;
    if (!account || loadingUrls || savingUrl) return;

    const fields = monitorForm.elements;
    const url = fields.url.value.trim();
    const interval = fields.interval_seconds.valueAsNumber;
    const threshold = fields.failure_threshold.valueAsNumber;
    const id = editingId;

    if (id === null && !isMonitorUrl(url)) {
        message('monitor-message', 'آدرس معتبر با http:// یا https:// وارد کنید (حداکثر ۲۰۴۸ کاراکتر).', 'error');
        fields.url.focus();
        return;
    }
    if (!Number.isInteger(interval) || interval < 30 || interval > 300) {
        message('monitor-message', 'بازهٔ پایش باید عدد صحیحی بین ۳۰ تا ۳۰۰ ثانیه باشد.', 'error');
        fields.interval_seconds.focus();
        return;
    }
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > 100) {
        message('monitor-message', 'آستانهٔ خطا باید عدد صحیحی بین ۰ تا ۱۰۰ باشد.', 'error');
        fields.failure_threshold.focus();
        return;
    }
    if (id === null && monitors.length >= 20) {
        message('monitor-message', 'حداکثر ۲۰ آدرس می‌توان ثبت کرد.', 'error');
        return;
    }

    const settings = { interval_seconds: interval, failure_threshold: threshold };
    savingUrl = true;
    updateMonitorControls();
    message('monitor-message', id === null ? 'در حال ثبت آدرس…' : 'در حال ذخیرهٔ تغییرات…');
    try {
        const result = await request(id === null ? '/urls' : `/urls/${id}`, {
            method: id === null ? 'POST' : 'PATCH',
            body: id === null ? { url, ...settings } : settings,
            account,
        });
        if (account !== session) return;

        // Prism ممکن است برای PATCH شناسهٔ ثابت نمونه را برگرداند.
        if (id === null || id === result.id) {
            monitors = [...monitors.filter(entry => entry.id !== result.id), result].sort((a, b) => a.id - b.id);
            renderMonitors();
            message('urls-message');
        }
        clearEditor();
        const action = id === null ? 'ثبت شد' : 'ویرایش شد';
        const values = `بازهٔ ${number.format(result.interval_seconds)} ثانیه و آستانهٔ ${number.format(result.failure_threshold)}`;
        message('monitor-message', `سرور برگرداند: ${result.url}، شناسهٔ ${number.format(result.id)}، ${values} (${action}).`, 'success');
    } catch (error) {
        if (account === session) message('monitor-message', error.message, 'error');
    } finally {
        if (account === session) {
            savingUrl = false;
            updateMonitorControls();
        }
    }
}

function resetReports(text = '') {
    statisticsData.hidden = true;
    alertsList.replaceChildren();
    message('statistics-message', text);
    message('alerts-message', text);
}

function syncReportOptions() {
    const previous = reportUrl.value;
    reportUrl.replaceChildren(...monitors.map(entry => new Option(entry.url, entry.id)));
    if (monitors.some(entry => String(entry.id) === previous)) {
        reportUrl.value = previous;
    }
    const ready = Boolean(reportUrl.value);
    reportUrl.disabled = !ready;
    reportDate.disabled = !ready;
    document.querySelector('#load-reports').disabled = !ready;
    if (!ready) {
        reportUrl.add(new Option('آدرسی برای انتخاب وجود ندارد', ''));
        reportVersion += 1;
        resetReports('پس از انتخاب آدرس، اطلاعات این بخش نمایش داده می‌شود.');
    } else if (reportUrl.value !== previous) {
        loadReports();
    }
}

function renderStatistics(stats, requestedDate, requestedId) {
    const date = stats.date === requestedDate
        ? `${stats.date} (UTC)` : `تاریخ پاسخ: ${stats.date} (UTC)، تاریخ درخواست: ${requestedDate}`;
    document.querySelector('#statistics-date').textContent = date;
    document.querySelector('#total-checks').textContent = number.format(stats.total_checks);
    document.querySelector('#successful-checks').textContent = number.format(stats.successful_checks);
    document.querySelector('#failed-checks').textContent = number.format(stats.failed_checks);
    statisticsChart.hidden = stats.total_checks === 0;
    if (stats.total_checks > 0) {
        document.querySelector('#successful-bar').style.width = `${100 * stats.successful_checks / stats.total_checks}%`;
        document.querySelector('#failed-bar').style.width = `${100 * stats.failed_checks / stats.total_checks}%`;
    }
    const notes = [];
    if (stats.url_id !== requestedId) {
        notes.push(`سرور آمار شناسهٔ ${number.format(stats.url_id)} را برگرداند.`);
    }
    if (stats.total_checks === 0) notes.push('برای تاریخ پاسخ بررسی‌ای ثبت نشده است.');
    message('statistics-message', notes.join(' '));
    statisticsData.hidden = false;
}

function renderAlerts(alerts, requestedId) {
    const items = alerts.map(alert => {
        const item = document.createElement('li');
        const time = document.createElement('time');
        const details = document.createElement('p');
        time.dateTime = alert.created_at;
        time.textContent = `${formatTime(alert.created_at)} (UTC)`;
        const address = alert.url_id === requestedId ? '' : ` برای آدرس با شناسهٔ ${number.format(alert.url_id)}`;
        details.textContent = `${number.format(alert.failure_count)} خطا با آستانهٔ ${number.format(alert.failure_threshold)}${address}`;
        item.append(time, details);
        return item;
    });
    alertsList.replaceChildren(...items);
    message('alerts-message', items.length ? '' : 'برای این آدرس هشداری ثبت نشده است.');
}

// تغییر انتخاب، پاسخ گزارش قبلی را حتی اگر دیرتر برسد از اعتبار می‌اندازد.
function loadReports(event) {
    event?.preventDefault();
    const account = session;
    const id = reportUrl.value;
    const date = reportDate.value;
    const version = ++reportVersion;
    if (!account || !id) return;

    resetReports('در حال دریافت…');
    const isCurrent = () => account === session && version === reportVersion;
    const requestedId = Number(id);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const query = new URLSearchParams({ date });
        request(`/urls/${id}/statistics?${query}`, { account })
            .then(stats => { if (isCurrent()) renderStatistics(stats, date, requestedId); })
            .catch(error => { if (isCurrent()) message('statistics-message', error.message, 'error'); });
    } else {
        message('statistics-message', 'یک تاریخ میلادی معتبر انتخاب کنید.', 'error');
        reportDate.focus();
    }
    request(`/urls/${id}/alerts`, { account })
        .then(alerts => { if (isCurrent()) renderAlerts(alerts, requestedId); })
        .catch(error => { if (isCurrent()) message('alerts-message', error.message, 'error'); });
}

if (apiBase) {
    document.querySelector('#api-address').textContent = apiBase;
    mockNote.hidden = !usesMockAddress;
    loginForm.noValidate = true;
    registerForm.noValidate = true;
    monitorForm.noValidate = true;
    reportsForm.noValidate = true;
    loginForm.addEventListener('submit', submitAuth);
    registerForm.addEventListener('submit', submitAuth);
    logoutButton.addEventListener('click', () => endSession('از حساب خارج شدید.'));
    monitorForm.addEventListener('submit', saveMonitor);
    refreshButton.addEventListener('click', refreshUrls);
    cancelButton.addEventListener('click', () => {
        clearEditor();
        monitorForm.elements.url.focus();
    });
    reportsForm.addEventListener('submit', loadReports);
    reportUrl.addEventListener('change', loadReports);
    reportDate.addEventListener('change', loadReports);
} else {
    const configMessage = document.querySelector('#config-message');
    configMessage.textContent = 'آدرس سرور در پارامتر api معتبر نیست.';
    configMessage.hidden = false;
    setAuthBusy(true);
}
