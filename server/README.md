# הרצת השרת

שלושה חלקים: **Caddy** (HTTPS), **api** (Node: מגיש את האפליקציה, התחברות וסנכרון) ו־**Postgres**. קונטיינר רביעי עושה גיבוי יומי. דרוש Docker עם Compose v2. עובד על x86 ועל ARM.

## התקנה

**1. דומיין.** צור תת־דומיין ב־duckdns.org והפנה אותו ל־IP הציבורי של המכונה. בלי HTTPS המצלמה והמיקרופון לא יעבדו.

**2. פורטים.** 80 ו־443, בשני מקומות:

- ב־Oracle Cloud: ‏VCN ← Security List ← Ingress Rules, ‏TCP 80 ו־443 מ־`0.0.0.0/0`.
- במכונה עצמה. באימג' Ubuntu של אורקל יש בדרך כלל כלל REJECT ב־iptables:

```bash
sudo iptables -I INPUT 1 -p tcp -m multiport --dports 80,443 -j ACCEPT
sudo netfilter-persistent save
```

ב־Oracle Linux: `sudo firewall-cmd --permanent --add-service={http,https} && sudo firewall-cmd --reload`

**3. הפעלה.**

```bash
git clone -b server https://github.com/davidkopiel/shiron.git
cd shiron/server
./martelo init        # דומיין + מפתח השירון (אפשר להדביק את הקישור האישי)
./martelo up
./martelo user add דודי   # מדפיס סיסמה
./martelo user admin דודי # מנהל: מכאן מוסיפים חברים מתוך האפליקציה, ב"עוד"
```

פותחים את `https://הדומיין` ונכנסים. התעודה מונפקת לבד תוך דקה. אם לא: `./martelo logs caddy`.

## תפעול

| פקודה | מה היא עושה |
|---|---|
| `./martelo update` | ‏git pull, בנייה והפעלה מחדש |
| `./martelo status` | מצב הקונטיינרים והגיבויים האחרונים |
| `./martelo user list` / `passwd NAME` / `disable NAME` | ניהול חברים |
| `./martelo backup` | גיבוי עכשיו (יש גם יומי, 14 אחרונים) |
| `./martelo restore FILE` | חזרה לגיבוי |

**הגיבויים נמצאים ב־`server/backups` על אותה מכונה.** אורקל רשאית לקחת מכונת Always Free שכמעט לא בשימוש, אז העתק אותם גם החוצה. למשל, מהמחשב שלך: `rsync -a ubuntu@HOST:shiron/server/backups/ ~/martelo-backups/`

שמור בצד גם את `server/.env`.

## איך זה עובד

- כל טלפון שומר עותק מלא ועובד גם בלי קליטה. השינויים נשלחים כשיש חיבור.
- `merge.js` רץ גם בטלפון וגם בשרת, ולכן שתי עריכות במקביל מתאחדות. באותו שדה, האחרונה קובעת.
- אם השרת שוחזר מגיבוי ישן, הטלפונים שולחים אליו מחדש כל מה שיש להם.
- הסיסמאות נשמרות כ־scrypt. אחרי 10 ניסיונות כושלים יש נעילה לרבע שעה.
- Postgres לא חשוף החוצה. ספר האקורדים נשאר מוצפן בריפו, והמפתח נמצא רק ב־`.env`.
