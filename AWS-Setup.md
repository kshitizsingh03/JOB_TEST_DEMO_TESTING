# Job Ready + LMS ko AWS par kaise chalayein

**Sabse pehle** apne domain ke do subdomain choose karo. Guide mein `app.example.com` aur `api.example.com` placeholders hain. Inko har jagah apne real names se replace karo. Commands Mac ke Terminal aur Ubuntu server ke liye hain. Fresh server par pehle staging test karo.

| Component | AWS setup | Configuration |
|---|---|---|
| React website | Amplify Hosting, GitHub se build | Public `VITE_API_URL=https://api.example.com` |
| Login, AI, resume, jobs, payments, LMS | EC2 Ubuntu 24.04 x86_64, Node 24, Nginx, systemd | Private `/opt/jobready/.env` |
| Main aur saare campus records | Usi EC2 par PostgreSQL, private loopback | `DATABASE_URL` setup script banata hai |
| Videos, PDF, audio | EC2 encrypted EBS par private folder, optional S3 | `LMS_MEDIA_DIR` ya `LMS_BUCKET` |
| Daily billing, pending media deletion | EC2 systemd timers | Traffic switch ke baad enable karo |
| Optional automatic captions | Python + local faster-whisper model | Section 8 |

**Dono HTTPS subdomains same registered domain ke hone chahiye.** Host-only session cookies API par hi rehti hain. App ko CSRF token authenticated response se milta hai. Default `amplifyapp.com` address aur kisi doosre domain ki API ka combination is setup mein login test karne ke liye mat use karo. Apna domain available na ho to local development ke steps section 9 mein hain.

Code ka base uploaded job_Test-main hai. Existing 001–023 SQL files ab `database/migrations/` mein hain. Separate LMS v9.5 patch ke new UI actions aur migration 024 include nahi kiye. Agar live DB already 024 par hai, is release se switch mat karna. Pehle matching application version reconcile karo. Is ZIP mein live users, uploads aur private credentials included nahi hain.

## 1. AWS aur GitHub ready karo

1. Mumbai region `ap-south-1` choose karo. AWS Budgets mein cost alerts set karo. Alerts spending ko automatically stop nahi karte. EC2, IPv4, disk, backups, bandwidth aur Amplify build charges ho sakte hain.
2. Mac par ZIP extract karo. **job-ready-aws folder ke andar ka content** ek private GitHub repository ki root par push karo. GitHub Desktop mein folder select karke new private repository publish kar sakte ho. Root par `package.json`, `amplify.yml`, `customHttp.yml` aur `src/` dikhne chahiye. Private .env, .pem, dumps aur node_modules commit mat karo.
3. Agar existing data chahiye, purane DB ke SQL editor mein `SHOW server_version;` aur `SELECT filename FROM public.schema_migrations ORDER BY filename;` chalao. PostgreSQL ka major version note karo. Existing backup le lo. Purana deployment abhi delete mat karo.
4. EC2 par **fresh** Ubuntu Server 24.04 LTS, x86_64 choose karo. Staging ke liye 2 GB RAM ya zyada rakhna useful hai. Real load aur speech jobs ke hisaab se size test karo. Encrypted gp3 volume par database, media aur backup working space ka provision karo. Single EC2 instance fail hone par API aur DB dono unavailable honge. Off-instance backups rakho.
5. Security group mein TCP 22 sirf apne IP se, 80 aur 443 public. 3001 aur 5432 public mat kholo. Elastic IP associate karo, DNS mein `api` ka A record us IP par lagao. `app` ka DNS Amplify dega.
6. Mac par AWS key aur downloaded ZIP ka actual path use karo. Example mein `203.0.113.10` ko apne EC2 IP se replace karo.

```bash
cd ~/Downloads
chmod 400 jobready.pem
scp -i jobready.pem JobReady-LMS-AWS.zip ubuntu@203.0.113.10:~/
ssh -i jobready.pem ubuntu@203.0.113.10
```

## 2. EC2 par setup

Ubuntu SSH terminal mein ye commands chalao. Last argument naya database major version hai. Fresh install ke liye 16, existing DB ke liye source se kam version mat use karo. Script 16–19 support karti hai. Version 17+ ke liye official PostgreSQL APT repo configure karti hai.

```bash
sudo apt-get update
sudo apt-get install -y unzip
unzip JobReady-LMS-AWS.zip
cd ~/job-ready-aws
sudo bash deploy/aws/prepare.sh app.example.com api.example.com 16
sudo nano /opt/jobready/.env
```

`prepare.sh` sirf fresh machine ke liye hai. Ye system packages install karta hai, dedicated user aur empty DB banata hai, random DB password aur CRON_SECRET generate karta hai, aur API ko localhost par configure karta hai. **Database restore se pehle API start mat karna.** Script dobara existing installation par mat chalana. Nano mein Ctrl+O, Enter, Ctrl+X se save karo.

## 3. Screenshot wali .env mein kya badlega

| Key | EC2 mein kya bharna hai |
|---|---|
| `DATABASE_URL` | Generated value rehne do. Format `postgresql://jobready:<password>@127.0.0.1:5432/jobready`. Purana pooler URL hatao. |
| `BASE_URL` | Website ka origin, jaise `https://app.example.com`. Email links aur login ke baad redirect yahin hoga. |
| `API_BASE_URL` | API ka origin, jaise `https://api.example.com`. End mein /api mat lagana. |
| `API_HOST`, `API_PORT` | `127.0.0.1`, `3001`. Nginx HTTPS ko yahan forward karta hai. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Existing bootstrap super-admin details. Email badalne se naya super-admin ban sakta hai. Password badalne se uski sessions revoke ho sakti hain. SaaS owner ka existing Google account rule `server/services/platform.js` mein unchanged hai. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Existing web OAuth client ke values. Naye domains Google Console mein register karo. |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_PROVIDER` | Current working AI provider ke exact values. Provider auto ho sakta hai. LLM_BASE_URL AI provider ka endpoint hai. Screenshot mein duplicate keys hain, har key ek hi baar rakho. |
| `LLM_MODEL_SMART` | Agar pehle configured tha toh wahi model. |
| `CRON_SECRET` | Setup ka naya random secret rehne do. Timer isi ko use karega. |
| `MAIL_TOKEN_KEY` | Existing Gmail connections preserve karne ke liye original 32-byte base64 key zaroor copy karo. Sirf fresh setup ke liye `openssl rand -base64 32`. |
| `RESEND_API_KEY`, `MAIL_FROM` | Platform emails ke liye original verified sender settings. |
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | Live job search ke liye current values. |
| `RAZORPAY_*`, `PLATFORM_RAZORPAY_*`, `CLIENT_RAZORPAY_JSON` | Payment merchants ki current IDs, keys aur matching webhook secrets. Staging par test keys use karo. |
| `OWNER_ONLY`, `PAID_RESUME_MONTHLY_LIMIT` | Existing deployment ki values preserve karo. |
| `LMS_MEDIA_DIR` | Default `/var/lib/jobready/media`. Source ke private files alag se copy karne honge. |

Secrets sirf EC2 par rakho. Shell mein .env ko source mat karo. App khud read karti hai. Screenshot ya GitHub mein koi full secret expose hua ho to use rotate karo. EC2 par changes ke baad `sudo systemctl restart jobready` use karo. Amplify variable change karne par frontend rebuild karo.

## 4. Purane users, LMS aur campus data

**Fresh empty project** ke liye section 5 par jao. Tables automatically banengi. **Existing business** ke liye pehle ek test restore karo. Migration scripts tables banati hain. Purane records transfer karne ke liye export aur restore dono chahiye.

1. Purane project mein confirm karo ki `public` aur `jr_*` schemas sirf isi app ke hain. Helper in schemas ke sab objects copy karta hai, including `jr_control`, campuses aur inline LMS content. Shared DB, custom extensions, external dependencies ya unrelated tables hon to pehle DBA se scope review karao. Provider-managed auth, storage buckets aur roles transfer nahi honge.
2. Final transfer ke time writes, old billing cron aur checkouts temporarily pause karo. Pending payment events reconcile karo. Purani database backup aur private media ki independent copy rakho. Source aur destination DB ek saath writable mat rakho.
3. EC2 par ubuntu user ke roop mein export kar sakte ho. Source ki direct ya session mode PostgreSQL connection lo, transaction pooler avoid karo. Source CA certificate private path par rakho. Host, port, user aur database source ke Connect panel se lo. Password prompt par enter karo ya permission 600 wali temporary .pgpass use karo. Password command mein mat likhna.

```bash
cd ~/job-ready-aws
export PGHOST='YOUR_SOURCE_POSTGRES_HOST'
export PGPORT='5432'
export PGDATABASE='postgres'
export PGUSER='YOUR_SOURCE_POSTGRES_USER'
export PGSSLMODE='verify-full'
export PGSSLROOTCERT="$HOME/source-ca.crt"
bash deploy/aws/export.sh "$HOME/jobready-transfer"
unset PGHOST PGPORT PGDATABASE PGUSER PGSSLMODE PGSSLROOTCERT
less "$HOME/jobready-transfer/contents.txt"
```

4. Sirf successful export aur trusted inventory verify karne ke baad restore karo. Same machine par fresh local DB ke liye ye command hai. Ismein sudo local peer authentication use karta hai. Helper existing tables milne par rukta hai. Restore ek transaction mein hota hai. Row counts comparison restore ke baad hota hai. Difference aane par activation rok kar investigate karo.

```bash
cd ~/job-ready-aws
bash deploy/aws/restore.sh "$HOME/jobready-transfer"
sudo -u jobready psql -d jobready -c "SELECT slug,active_count,balance FROM jr_control.clients ORDER BY slug"
```

5. Har campus ke learner counts, users, credits, fees aur receipts compare karo. Existing disk media `/var/lib/jobready/media/<campus>/<file-id>` structure mein copy karo, owner jobready aur private permissions rakho. Bucket objects ko exact object keys ke saath transfer karo. Database dump mein external files ki bytes nahi aati. Purane domain ke links jo content mein manually paste hue hain, unhe bhi check karo.
6. Backup aur export files sensitive hain. Encrypted off-instance backup ka restore verify karo, temporary credentials aur transfer files ko retention policy ke hisaab se remove karo. Public repos mein kabhi upload mat karo.

## 5. HTTPS aur backend on karo

DNS A record resolve hone ke baad, API hostname ke saath Certbot chalao. Firewall par port 80 open hona chahiye.

```bash
cd ~/job-ready-aws
sudo certbot --nginx --redirect -d api.example.com
sudo bash deploy/aws/activate.sh --database-ready
curl -fsS https://api.example.com/api/health
sudo systemctl status jobready --no-pager
```

Activation main migrations, existing campuses ki LMS migrations aur bootstrap admin apply karta hai. Health JSON mein `ok: true`, `db.reachable: true` aur empty `missing` dekho. Health pass hona actual AI generation, mail ya payment ka proof nahi hai. API error ke liye `sudo journalctl -u jobready -n 60 --no-pager` aur `sudo nginx -t` dekho.

## 6. AWS Amplify Hosting connect karo

1. Amplify console mein GitHub se new app connect karo. Private repo aur intended branch select karo. Root ka `amplify.yml` Node 24, npm ci aur Vite build use karta hai. Output folder `dist` hai.
2. Hosting → Environment variables mein **sirf** `VITE_API_URL=https://api.example.com` set karo. Ye public value hai. Ismein /api add mat karo. Build start karne se pehle ye key set hona zaroori hai.
3. Hosting → Rewrites and redirects ke JSON editor mein `deploy/aws/rewrites.json` ki array use karo. Fresh app par default catch-all 404 ki jagah SPA rule lagao. API requests already API subdomain par jaati hain.
4. Hosting → Custom domains mein apna domain add karo. `app` ko selected branch se map karo. DNS provider mein console ke validation aur routing records add karo. Existing root website ya mail DNS ko overwrite mat karo.
5. Deploy ke baad build log aur `https://app.example.com/login`, `/admin/login`, `/learn`, `/c/<slug>/learn` refresh karke check karo. DevTools Network mein requests `https://api.example.com/api/...` par honi chahiye.

## 7. Google, payments aur final switch

Google Cloud Console mein same OAuth Web client edit karo. Authorized JavaScript origin **https://app.example.com** rakho. Authorized redirect URIs mein dono exact addresses add karo.

```text
https://api.example.com/api/auth/google/callback
https://api.example.com/api/admin/gmail/callback
```

Gmail sender ke liye Gmail API enable aur consent configure karo. Rollback window tak purane OAuth redirect entries rakh sakte ho. Users ko naye domain par dobara sign in karna hoga.

| Razorpay merchant | payment.captured webhook |
|---|---|
| Main student | `https://api.example.com/api/razorpay/webhook?campus=main` |
| Client student | `https://api.example.com/api/razorpay/webhook?campus=YOUR_SLUG` |
| Wallet | `https://api.example.com/api/razorpay/webhook?kind=wallet` |

Pehle test mode mein Google, logout, resume PDF import, AI generation, student payments, wallet recharge, admin CSV, enrolment email, learner password, video upload/play/seek, assignment aur second-campus isolation check karo. Existing LMS product access rules same hain. Active LMS campus aur enrolled account se test karo.

Live traffic aur webhooks AWS par switch karne ke baad, old cron band hone ki confirmation lo. Tabhi scheduled tasks enable karo. Billing 02:00 UTC yani 07:30 IST par chalegi. Cleanup queued media deletions retry karta hai.

```bash
sudo systemctl enable --now jobready-billing.timer jobready-cleanup.timer
sudo systemctl list-timers 'jobready-*'
sudo journalctl -u jobready-task@billing.service -n 30 --no-pager
```

Rollback ke liye purana setup aur backup available rakho. Agar AWS par new writes aa chuki hain, traffic freeze karke new records aur payment events reconcile karo. Stale DB par seedha switch karne se data loss ho sakta hai.

## 8. Optional storage aur speech

**S3**. Mumbai mein dedicated private bucket banao, Block Public Access on rakho. `deploy/aws/s3-role.json` ka bucket placeholder replace karke EC2 IAM role ko policy attach karo. Bucket CORS mein `deploy/aws/s3-cors.json` ka app origin replace karke save karo. EC2 par ye command chalao.

```bash
cd /tmp
sudo -u jobready env PATH="/opt/jr-node/bin:$PATH" /opt/jr-node/bin/npm --prefix /opt/jobready run aws:s3
sudo nano /opt/jobready/.env
```

`LMS_BUCKET` mein bucket name aur `LMS_STORAGE_REGION=ap-south-1` rakho. AWS access keys paste karne ki zaroorat nahi. Role se temporary credentials milenge. SDK optional hai, fresh npm ci ke baad `aws:s3` dobara chalao. Agar S3 pehle se use kar rahe ho to activation se pehle ye step karo. Existing local files ka folder preserve karo.

**Captions**. Optional Python worker ke liye sufficient RAM aur local compatible multilingual model directory chahiye. Model auto-download nahi hota. API ke saath resource contention ho to separate worker use karo.

```bash
sudo -u jobready python3 -m venv /var/lib/jobready/voice
sudo -u jobready /var/lib/jobready/voice/bin/pip install faster-whisper
```

`.env` mein `LMS_PYTHON=/var/lib/jobready/voice/bin/python` aur `LMS_WHISPER_MODEL=/var/lib/jobready/models/your-model` set karo. Model place karne ke baad worker manually har enabled campus ke liye chalao. `main` ki jagah slug use kar sakte ho.

```bash
sudo -u jobready /opt/jr-node/bin/node /opt/jobready/scripts/lms-captions.js main
```

**RDS optional**. Default migration helpers local PostgreSQL ke liye hain. RDS par alag restore workflow chahiye. Private DB security group mein sirf EC2 security group allow karo. App user ko schema creation aur table ownership chahiye. RDS hostname ka DATABASE_URL aur readable AWS CA bundle ka PG_CA_FILE set karo. Remote TLS verification enabled hai.

## 9. Local checks aur future updates

Mac par Node 24 ke saath extracted project root mein chalao. Dependencies fresh install karo. Mac ka node_modules Linux par copy mat karo.

```bash
npm ci --include=dev --include=optional
npm run test:all
VITE_API_URL=https://api.example.com npm run build
```

Local dev ke liye `.env.example` se private `.env` banao. Separate development PostgreSQL, test secrets, `BASE_URL=http://localhost:5173`, blank `API_BASE_URL`, blank `VITE_API_URL` aur blank `LMS_MEDIA_DIR` use karo. Google client mein local callback register karo. `npm run dev` API bhi locally mount karega.

GitHub push se Amplify frontend update hota hai. EC2 backend update separately deploy karo. Backup lo, staging par test karo, API stop karo aur new release ki server, scripts, database, data aur package files sync karo. Private .env aur media preserve karo. Dependencies reinstall karke activation rerun karo. One-time prepare script repeat mat karo.

### Verification status

Node 24 par isolated PGlite database aur simulated providers ke saath 72 automated tests pass hue. Frontend routing aur tokens ko simulated fetch se check kiya. Is environment mein npm registry access restricted tha aur available dependency copy mein Linux Rollup binary nahi thi. Full Vite production build aur real browser walkthrough pending hain. EC2 scripts, real PostgreSQL transfer, DNS, HTTPS, live OAuth, AI, Gmail, payments aur S3 ko AWS staging par verify karna baaki hai.

### Official references

[Amplify build settings](https://docs.aws.amazon.com/amplify/hosting/userguide/build-settings.html) · [SPA rewrites](https://docs.aws.amazon.com/amplify/hosting/userguide/redirect-rewrite-examples.html) · [Custom DNS](https://docs.aws.amazon.com/amplify/hosting/userguide/to-add-a-custom-domain-managed-by-a-third-party-dns-provider.html) · [EC2 role](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/loading-node-credentials-iam.html) · [PostgreSQL versions](https://www.postgresql.org/download/linux/ubuntu/) · [Source connection](https://supabase.com/docs/guides/database/connecting-to-postgres) · [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) · [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html)
