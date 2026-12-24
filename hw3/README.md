<div dir="rtl">

# تمرین ۳ — داشبورد پایش HTTP

یک داشبورد ساده با HTML، CSS و JavaScript برای دیدن وضعیت آدرس‌ها، آمار روزانه و هشدارها. [قرارداد API](http-monitor.yaml)

## اجرا

از ریشهٔ مخزن، Prism را در ترمینال اول اجرا کنید. Node.js نسخهٔ ۲۴٫۱۸ یا جدیدتر لازم است.

```bash
cd hw3
npx --yes @stoplight/prism-cli@5.16.0 mock http-monitor.yaml --host 127.0.0.1 --port 4010
```

در ترمینال دوم، باز هم از ریشهٔ مخزن اجرا کنید.

```bash
cd hw3
python3 -m http.server 8033 --bind localhost
```

داشبورد را در [localhost:8033](http://localhost:8033/) باز کنید. آدرس پیش‌فرض API، `http://localhost:4010` است. برای سرور دیگر، پارامتر `api` را عوض کنید. سرور باید در تنظیمات CORS، آدرس رابط کاربری را مجاز کند.

```text
http://localhost:8033/?api=http%3A%2F%2Flocalhost%3A8080
```

## امتحان کردن داشبورد

با `demo_user` و `example-password` وارد شوید. می‌توانید آدرسی اضافه کنید یا بازه و آستانهٔ خطای آدرس اول را ویرایش کنید. برای دیدن آمار نمونه، همان آدرس و تاریخ `2026-12-05` را انتخاب کنید. گزارش روزانه بر اساس UTC است.

Prism پاسخ‌های نمونه را برمی‌گرداند. ثبت‌نام و تغییر آدرس‌ها در آن ذخیره نمی‌شوند. ورود هم با ورودی‌هایی که قالب معتبر دارند پاسخ نمونه می‌گیرد، حتی اگر قبلاً ثبت‌نام نکرده باشید.

برای گرفتن خطای ورود `401` یا ثبت‌نام تکراری `409` از خود Prism، از `Prefer` استفاده کنید.

```bash
curl -i http://localhost:4010/login \
  -H 'Content-Type: application/json' -H 'Prefer: code=401' \
  -d '{"username":"unknown_user","password":"wrong-password"}'

curl -i http://localhost:4010/users \
  -H 'Content-Type: application/json' -H 'Prefer: code=409' \
  -d '{"username":"demo_user","password":"example-password"}'
```

## کمک هوش مصنوعی

برای خواندن قرارداد، پیش‌نویس رابط و نوشتن همین README از هوش مصنوعی (Codex) کمک گرفتم. در تست فرم‌ها و خطاهای API هم از آن استفاده کردم.

</div>
