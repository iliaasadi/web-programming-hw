const searchForm = document.querySelector('#search-form');
const cityInput = document.querySelector('#city');
const searchButton = searchForm.querySelector('button');
const message = document.querySelector('#message');
const cityResults = document.querySelector('#city-results');
const cityList = document.querySelector('#city-list');
const currentWeather = document.querySelector('#current-weather');
const forecast = document.querySelector('#forecast');
const forecastDays = document.querySelector('#forecast-days');
const dayTemplate = document.querySelector('#forecast-day-template');
const recentSection = document.querySelector('#recent-cities');
const recentList = document.querySelector('#recent-cities-list');
const unitButton = document.querySelector('#unit-button');
const numberFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });
const weekdayFormat = new Intl.DateTimeFormat('fa-IR', { weekday: 'long', timeZone: 'UTC' });
const cacheDuration = 30 * 60 * 1000;
const currentFields = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'wind_speed_10m', 'weather_code', 'is_day'];
const dailyFields = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_probability_max'];
const recentCitiesKey = 'weather-midterm:recent-cities';
const temperatureUnitKey = 'weather-midterm:temperature-unit';

const weatherGroups = [
    [[0], 'صاف', '☀️'],
    [[1, 2], 'کمی ابری', '🌤️'],
    [[3], 'ابری', '☁️'],
    [[45, 48], 'مه', '🌫️'],
    [[51, 53, 55, 56, 57], 'نم‌نم باران', '🌦️'],
    [[61, 63, 65, 66, 67], 'باران', '🌧️'],
    [[71, 73, 75, 77], 'برف', '❄️'],
    [[80, 81, 82], 'رگبار باران', '🌧️'],
    [[85, 86], 'رگبار برف', '🌨️'],
    [[95, 96, 99], 'رعد و برق', '⛈️'],
];

const storedCities = readStorage(recentCitiesKey);
// شهر ذخیره‌شده برای انتخاب دوباره به نام و مختصات نیاز دارد.
let recentCities = Array.isArray(storedCities)
    ? storedCities.filter(city => city?.name && Number.isFinite(city.latitude) && Number.isFinite(city.longitude)).slice(0, 5)
    : [];
let useFahrenheit = readStorage(temperatureUnitKey) === 'fahrenheit';
let displayedWeather = null;

// نام و موقعیت شهر را نشان می‌دهد، حتی اگر سرویس استان یا کشور را نداده باشد.
function cityLabel(city) {
    return [city.name, city.admin1 || 'استان نامشخص', city.country || 'کشور نامشخص'].join('، ');
}

// برای کارت فعلی و کارت‌های روزانه از همین جدول استفاده می‌کند.
function weatherForCode(code) {
    for (const [codes, label, icon] of weatherGroups) {
        if (codes.includes(code)) {
            return { label, icon };
        }
    }

    return { label: 'نامشخص', icon: '' };
}

// عدد فارسی را کنار یکا می‌گذارد و جای دادهٔ گمشده خط تیره می‌آورد.
function measurement(value, unit) {
    return Number.isFinite(value) ? `${numberFormat.format(value)}${unit}` : '—';
}

// دادهٔ API سلسیوس است و تبدیل فقط در زمان نمایش انجام می‌شود.
function temperature(value, unit = '°') {
    if (!Number.isFinite(value)) {
        return '—';
    }

    return measurement(useFahrenheit ? value * 9 / 5 + 32 : value, unit);
}

// اطلاعات هر روز را از اندیس یکسان آرایه‌های daily می‌خواند.
function renderForecast(daily, cityDate) {
    const cards = [];

    for (const [index, date] of daily.time.entries()) {
        const card = dayTemplate.content.firstElementChild.cloneNode(true);
        const weather = weatherForCode(daily.weather_code[index]);
        const icon = card.querySelector('.day-icon');

        // تاریخ بدون ساعت را در UTC می‌خوانیم تا روز هفته با منطقهٔ مرورگر عوض نشود.
        card.querySelector('h3').textContent = date === cityDate ? 'امروز' : weekdayFormat.format(new Date(date));
        icon.textContent = weather.icon || weather.label;
        if (weather.icon) {
            icon.setAttribute('role', 'img');
            icon.setAttribute('aria-label', weather.label);
        }

        card.querySelector('.day-high').textContent = `بیشینه ${temperature(daily.temperature_2m_max[index])}`;
        card.querySelector('.day-low').textContent = `کمینه ${temperature(daily.temperature_2m_min[index])}`;
        card.querySelector('.rain-chance').textContent = `بارش ${measurement(daily.precipitation_probability_max[index], '٪')}`;
        cards.push(card);
    }

    forecastDays.replaceChildren(...cards);
}

// تاریخ امروز شهر را با منطقهٔ زمانی آن، حتی پس از تغییر ساعت رسمی، پیدا می‌کند.
function dateInCity(timeZone, offsetSeconds) {
    const now = new Date();
    if (timeZone) {
        try {
            const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
            }).formatToParts(now);
            const { year, month, day } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
            return `${year}-${month}-${day}`;
        } catch (error) {
            if (!(error instanceof RangeError)) {
                throw error;
            }
        }
    }

    // پاسخ‌های قدیمی کش ممکن است فقط اختلاف زمانی با UTC را داشته باشند.
    const offset = Number.isFinite(offsetSeconds) ? offsetSeconds : 0;
    return new Date(now.getTime() + offset * 1000).toISOString().slice(0, 10);
}

// کارت فعلی را پر می‌کند و پیش‌بینی هفت روز را نشان می‌دهد.
function renderWeather(city, { current, daily, timezone, utc_offset_seconds }) {
    const weather = weatherForCode(current.weather_code);
    const icon = current.is_day === 0 && current.weather_code === 0 ? '🌙' : weather.icon;
    const unit = useFahrenheit ? 'فارنهایت' : 'سلسیوس';

    document.querySelector('#current-city').textContent = [city.name, city.country].filter(Boolean).join('، ');
    document.querySelector('#current-temperature').textContent = temperature(current.temperature_2m);
    document.querySelector('#current-unit').textContent = ` ${unit}`;
    document.querySelector('#forecast-unit').textContent = `(${unit})`;
    document.querySelector('#apparent-temperature').textContent = temperature(current.apparent_temperature, `° ${unit}`);
    document.querySelector('#humidity').textContent = measurement(current.relative_humidity_2m, '٪');
    document.querySelector('#wind-speed').textContent = measurement(current.wind_speed_10m, ' کیلومتر بر ساعت');
    const condition = document.querySelector('#current-condition');
    condition.textContent = weather.label;
    if (current.is_day === 0 || current.is_day === 1) {
        const period = current.is_day === 1 ? 'روز' : 'شب';
        condition.textContent = `${period}، ${weather.label}`;
    }
    document.querySelector('#current-icon').textContent = icon;
    currentWeather.classList.toggle('night', current.is_day === 0);

    renderForecast(daily, dateInCity(timezone, utc_offset_seconds));
    unitButton.textContent = useFahrenheit ? 'نمایش دما به سلسیوس' : 'نمایش دما به فارنهایت';
    currentWeather.hidden = false;
    forecast.hidden = false;
}

// پیش از نمایش یا ذخیره، فیلدهای هوای فعلی و هر هفت روز را بررسی می‌کند.
function isCompleteForecast(weather) {
    const daily = weather?.daily;
    const current = weather?.current;
    if (!daily || !current || !currentFields.every(field => current[field] === null || Number.isFinite(current[field]))) {
        return false;
    }

    if (!Array.isArray(daily.time) || daily.time.length !== 7 || !daily.time.every(isForecastDate)) {
        return false;
    }

    // مقدار null نشان می‌دهد سرویس آن اندازه‌گیری را گزارش نکرده است.
    return dailyFields.every(field => Array.isArray(daily[field]) && daily[field].length === 7
        && daily[field].every(value => value === null || Number.isFinite(value)));
}

// تاریخ روزانه باید یک تاریخ واقعی بدون ساعت و با قالب YYYY-MM-DD باشد.
function isForecastDate(value) {
    if (typeof value !== 'string') {
        return false;
    }

    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// اگر داده‌ای در حافظهٔ مرورگر خوانده نشد، مقدار خالی می‌دهد.
function readStorage(key) {
    try {
        return JSON.parse(localStorage.getItem(key));
    } catch {
        return null;
    }
}

// داده یا انتخاب کاربر را در حافظهٔ مرورگر نگه می‌دارد.
function writeStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // در صورت خطای ذخیره‌سازی، صفحه همچنان کار می‌کند.
    }
}

// دو نام متفاوت برای یک مختصات، کلید یکسانی می‌گیرند.
function forecastKey(city) {
    return `weather-midterm:${city.latitude},${city.longitude}`;
}

// دادهٔ سالم ذخیره‌شده را برای استفادهٔ عادی یا زمان قطعی می‌خواند.
function readSavedForecast(key) {
    const saved = readStorage(key);
    if (Number.isFinite(saved?.savedAt) && saved.savedAt <= Date.now() && isCompleteForecast(saved.weather)) {
        return saved;
    }

    return null;
}

// سن داده را به فارسی و با دقت یک دقیقه می‌نویسد.
function forecastAge(savedAt) {
    const minutes = Math.floor((Date.now() - savedAt) / 60000);
    return minutes === 0 ? 'کمتر از یک دقیقه پیش' : `${numberFormat.format(minutes)} دقیقه پیش`;
}

// هم‌زمانی جست‌وجو و انتخاب شهرهای اخیر را محدود می‌کند.
function setBusy(isBusy) {
    searchButton.disabled = isBusy;
    recentSection.disabled = isBusy;
}

// دکمهٔ هر شهر اخیر مستقیماً از مختصات آن استفاده می‌کند.
function renderRecentCities() {
    recentList.replaceChildren();
    for (const city of recentCities) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = cityLabel(city);

        // انتخاب شهر اخیر فرم جست‌وجو را ارسال نمی‌کند.
        button.addEventListener('click', () => {
            cityInput.value = city.name;
            cityInput.removeAttribute('aria-invalid');
            selectCity(city);
            message.focus();
        });
        recentList.append(button);
    }

    recentSection.hidden = recentCities.length === 0;
}

// فقط شهرهایی که هوایشان نمایش داده شده در تاریخچه می‌آیند.
function showWeather(city, weather) {
    renderWeather(city, weather);
    displayedWeather = { city, weather };

    const { name, admin1, country, latitude, longitude } = city;
    const viewedCity = { name, admin1, country, latitude, longitude };
    const key = forecastKey(city);
    // همان مختصات را از جای قبلی حذف می‌کنیم و به ابتدای فهرست می‌بریم.
    recentCities = [viewedCity, ...recentCities.filter(previous => forecastKey(previous) !== key)].slice(0, 5);
    writeStorage(recentCitiesKey, recentCities);
    renderRecentCities();
}

// یکا را عوض می‌کند و همان دادهٔ روی صفحه را دوباره نمایش می‌دهد.
function toggleTemperatureUnit() {
    useFahrenheit = !useFahrenheit;
    writeStorage(temperatureUnitKey, useFahrenheit ? 'fahrenheit' : 'celsius');
    if (displayedWeather) {
        renderWeather(displayedWeather.city, displayedWeather.weather);
    }
}

// پس از انتخاب شهر، کش مختصات را می‌خواند و در صورت نیاز درخواست تازه می‌فرستد.
async function selectCity(city) {
    cityResults.hidden = true;
    cityList.replaceChildren();
    currentWeather.hidden = true;
    forecast.hidden = true;
    displayedWeather = null;
    message.classList.remove('error');
    message.textContent = `در حال دریافت وضعیت هوای ${city.name}…`;
    setBusy(true);

    const cacheKey = forecastKey(city);
    const cached = readSavedForecast(cacheKey);
    try {
        if (cached && Date.now() - cached.savedAt < cacheDuration) {
            showWeather(city, cached.weather);
            message.textContent = `داده از حافظهٔ موقت است و ${forecastAge(cached.savedAt)} دریافت شده.`;
            return;
        }

        const url = new URL('https://api.open-meteo.com/v1/forecast');
        url.search = new URLSearchParams({
            latitude: city.latitude,
            longitude: city.longitude,
            current: currentFields.join(','),
            daily: dailyFields.join(','),
            timezone: 'auto',
            forecast_days: '7',
        });

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error('Forecast request failed');
        }

        const weather = await response.json();
        if (!isCompleteForecast(weather)) {
            throw new Error('Incomplete forecast');
        }

        showWeather(city, weather);
        writeStorage(cacheKey, { weather, savedAt: Date.now() });
        message.textContent = '';
    } catch {
        message.classList.add('error');
        if (cached) {
            showWeather(city, cached.weather);
            message.textContent = `وضعیت تازه دریافت نشد. دادهٔ قدیمی ${forecastAge(cached.savedAt)} دریافت شده است.`;
        } else {
            message.textContent = 'وضعیت هوا دریافت نشد. دوباره تلاش کنید.';
        }
    } finally {
        setBusy(false);
    }
}

// نتیجه‌های API را به دکمه‌های قابل انتخاب تبدیل می‌کند.
function showCities(cities) {
    for (const city of cities) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = cityLabel(city);

        // بعد از انتخاب، فوکوس از دکمهٔ حذف‌شده به پیام منتقل می‌شود.
        button.addEventListener('click', () => {
            selectCity(city);
            message.focus();
        });
        item.append(button);
        cityList.append(item);
    }

    cityResults.hidden = false;
}

// نام شهر را بدون بارگذاری دوبارهٔ صفحه به Open-Meteo می‌فرستد.
async function handleSearch(event) {
    event.preventDefault();

    if (searchButton.disabled) {
        return;
    }

    const name = cityInput.value.trim();
    cityResults.hidden = true;
    cityList.replaceChildren();

    if (!name) {
        cityInput.setAttribute('aria-invalid', 'true');
        message.classList.add('error');
        message.textContent = 'نام شهر را وارد کنید.';
        cityInput.focus();
        return;
    }

    cityInput.removeAttribute('aria-invalid');
    message.classList.remove('error');
    message.textContent = 'در حال جست‌وجو…';
    setBusy(true);

    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = new URLSearchParams({ name, count: '5', language: 'fa' });

    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error('Geocoding request failed');
        }

        const data = await response.json();
        const cities = data.results ?? [];

        if (cities.length === 0) {
            message.textContent = 'شهری با این نام پیدا نشد.';
        } else if (cities.length === 1) {
            await selectCity(cities[0]);
        } else {
            message.textContent = `${cities.length.toLocaleString('fa-IR')} نتیجه پیدا شد.`;
            showCities(cities);
        }
    } catch {
        message.classList.add('error');
        message.textContent = 'جست‌وجو انجام نشد. دوباره تلاش کنید.';
    } finally {
        setBusy(false);
    }
}

searchForm.addEventListener('submit', handleSearch);
unitButton.addEventListener('click', toggleTemperatureUnit);
renderRecentCities();
