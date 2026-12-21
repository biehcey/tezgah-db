# Tezgah

PostgreSQL için kişisel, yerel çalışan bir veritabanı yönetim aracı. Node.js 22 veya üstü gerekir.

## Kullanım

```sh
npx tezgah-db            # rastgele port, tarayıcıyı açar
npx tezgah-db --port 7000
npx tezgah-db --no-open  # yalnızca adresi terminale yazar
```

Sunucu yalnızca `127.0.0.1`'de dinler. Her açılışta rastgele bir erişim anahtarı üretilir; tarayıcı terminalde yazan `http://127.0.0.1:<port>/?t=<anahtar>` adresiyle açılır. Tezgah yeniden başlatıldığında eski sekme geçersiz olur; terminaldeki yeni adresi açın.

## Script çalıştırma kısayolları

Konsol sekmesinde **Ctrl/Cmd+Enter** artık tüm script'i değil, *Çalışacak aralığı* çalıştırır: metin seçiliyse seçimi, değilse imlecin bulunduğu ifadeyi (imleç ifadeler arasındaysa imleçten önceki en yakın ifadeyi). Editör odaktayken ve seçim yokken çalışacak ifade hafif bir zeminle gösterilir. Aralık sunucuya tek başına bir script olarak gider: Çalıştırma modu, Yazma kilidi, karar kartı ve Deneme modu aralık için de aynen işler; hata ve satır işaretleri editördeki gerçek satırlara düşer.

| Kısayol | Eylem |
| --- | --- |
| Ctrl/Cmd+Enter | Çalışacak aralığı çalıştır (▶ Çalıştır) |
| Ctrl/Cmd+Shift+Enter | Çalışacak aralığı dene (⟲ Dene) |
| Ctrl/Cmd+Alt+Enter | Tüm script'i çalıştır (Tümünü çalıştır) |
| Ctrl/Cmd+Alt+Shift+Enter | Tüm script'i dene (Tümünü dene) |

Windows'ta AltGr, Ctrl+Alt sayılır ve karakter yazmaz. Tablo sekmesinde kısayollar değişmez: Ctrl/Cmd+Enter Uygula, +Shift Dene, +Alt SQL çekmecesi.

## Diğer kısayollar

| Kısayol | Eylem |
| --- | --- |
| Ctrl/Cmd+F | Editörde ara / değiştir (F3 ya da Ctrl/Cmd+G sonraki, +Shift önceki eşleşme) |
| Ctrl/Cmd+C | Grid seçimini TSV olarak kopyala |
| Ctrl/Cmd+K | Hızlı geçiş ve komut paleti |
| Ctrl/Cmd+B | Gezgini göster/gizle |
| `?` | Kısayol sayfası (bir metin alanı odakta değilken; Durum çubuğundaki **?** düğmesi de açar) |
| Alt+W | Aktif sekmeyi kapat (Ctrl+F4 ve Ctrl/Cmd+W tarayıcıya ayrılmıştır) |
| Alt+← / Alt+→ (macOS: ⌃← / ⌃→) | Önceki / sonraki sekme, uçlarda başa/sona sarar; editördeyken de çalışır |

Sekme şeridinde sağ tık menüsü IntelliJ'deki gibi sekmeyi, diğer sekmeleri, tüm sekmeleri ya da soldaki/sağdaki sekmeleri kapatır; orta tık sekmeyi kapatır, × düğmesine Alt+tık diğer sekmeleri kapatır. Kapanacaklar arasında bekleyen değişikliği olan Tablo sekmesi varsa önce sorulur.

Grid'de sağ tık → **Kopyala** alt menüsü seçimi TSV, başlıklı TSV, CSV, Markdown, JSON ya da INSERT olarak kopyalar. Tüm kısayolların listesi kısayol sayfasında ve paletteki "Kısayollar" komutundadır.

## Tema ve arayüz tercihleri

Tema Ctrl/Cmd+K paletindeki **Tema: Sistem / Açık / Koyu** komutlarıyla seçilir; Sistem işletim sisteminin açık/koyu ayarını izler. Tema, gezginin görünürlüğü ve genişliği, editör/sonuç oranı ve Sonuç alanının daraltılmışlığı bağlantı ayarlarından ayrı olarak yapılandırma dizinindeki `arayuz.json` dosyasında saklanır.

## Sunucu bildirimleri

Çalıştırma sırasında Postgres'in gönderdiği `NOTICE`, `WARNING`, `INFO`, `LOG` ve `DEBUG` mesajları (ör. PL/pgSQL'deki `RAISE NOTICE`) Sonuç alanındaki **Bildirimler (N)** sekmesinde, geldikleri ifadenin satırıyla, seviyesiyle ve varsa `DETAIL`/`HINT` ile gösterilir; sekme yalnızca bildirim geldiyse görünür. Bildirimler geldikçe görünür; Deneme modunda ve Autocommit'te de gösterilir. Bir çalıştırmada ilk 1000 bildirim gösterilir, gerisi sayılır. Bildirimler Çalıştırma kaydına yazılmaz; Tablo sekmesinde gösterilmez.

## prod salt okunurluğu

`prod` etiketli bir hedef salt okunur açılır: bağlantılar `default_transaction_read_only=on` ile kurulur, script'ler `BEGIN READ ONLY` ile başlar ve yazma girişimlerini Postgres reddeder. Salt okunurken transaction dışı (Autocommit) script'ler sunucuya hiç gönderilmez. Hedef başlığındaki kilit düğmesi (Salt okunur / YAZMA AÇIK; Tablo sekmesinde tablo başlığında) yazma modunu tek tıkla açar ve kapatır, Ctrl/Cmd+K paletindeki "Yazma modunu aç/kapat" komutu da aynı işi yapar; kilit sekme ve hedef başınadır: bir sekmede yazmayı açmak başka bir sekmeyi etkilemez, sekmenin hedefi değişince ya da Tezgah yeniden açılınca kilit kapanır. Çalıştırmadan önce ayrıca onay istenmez.

**prod salt okunurluğu bir kaza önleyicidir, güvenlik sınırı değildir.** Yanlış sekmede yanlışlıkla yazmayı önler; veritabanı kullanıcısının yetkilerini kısıtlamaz. prod'u gerçekten korumak için salt okunur yetkili bir rol kullanın.

## Okuma modu

Yalnızca okuma ifadelerinden (`SELECT`, `TABLE`, `VALUES`, `SHOW`, ANALYZE'sız `EXPLAIN`, DML içermeyen `WITH`) oluşan bir script, ortam etiketinden bağımsız olarak `BEGIN READ ONLY` ile çalışır ve commit/rollback sorulmaz. Transaction daha fazla satır çekilebilsin diye açık kalır; sekmede yeniden çalıştırınca, sekme kapanınca, bağlantı kopunca ya da Karar süresi dolunca geri alınır.

Okuma modu ifadeye bakarak karar verir ve yanılabilir: yazan bir fonksiyonu çağıran bir `SELECT` (ör. `SELECT nextval(...)`) de okuma sayılır. Böyle bir ifadeyi Postgres `25006` hatasıyla reddeder; hiçbir şey yazılmaz ve hatanın yanındaki "Transaction modunda çalıştır" düğmesi script'i karar kartlı çalıştırır.

## Tablo sekmesi

Tablo sekmesi her sayfayı kısa, ayrı bir `BEGIN READ ONLY` sorgusuyla çeker ve açık transaction tutmaz. PK'lı tabloda varsayılan sıralamayla sayfalar keyset ile çekilir. PK'sız tabloda ya da kendi `ORDER BY`'ınızla sayfalar `OFFSET` ile çekilir: **sayfalar arası tutarlılık garanti değildir**; sayfalar arasında tablo değişirse satırlar atlanabilir ya da tekrar görünebilir.

## Gezgin

Gezginde bir şema açılınca altındaki nesneler türlerine göre klasörlenir: Tablolar, Görünümler, Materialized view'lar, Fonksiyonlar, Prosedürler ve Sequence'ler. Klasör başlığında nesne sayısı yazar, boş klasörler gizlenir. Bölümlü ve foreign tablolar, aggregate ve window fonksiyonları soluk bir işaretle ayrılır; her fonksiyon aşırı yüklemesi `ad(argümanlar)` etiketli ayrı bir satırdır, `pg_catalog`'un fonksiyonları gezginde yoktur. Bir kolona bağlı sequence'in yanında `tablo.kolon` yazar.

Tablo ve materialized view satırının oku (klavyede →) Index'ler ve Trigger'lar klasörlerini açar; satıra tıklamak Tablo sekmesini açar. Gezgin araması nesne, index ve trigger adlarında arar ve eşleşmenin yolunu açar; yalnızca katalogu yüklenmiş şemalarda bulur ve kendisi bir şey yüklemez. Gezgin ↑/↓, Home/End ve ←/→ ile gezilir; sağ tık menüsü (ya da bağlam menüsü tuşu, Shift+F10) "DDL'i göster" ve "Adı kopyala" içerir. Gezginden hiçbir nesne oluşturulmaz ya da değiştirilmez.

## DDL görünümü

Fonksiyon, prosedür, sequence, index ya da trigger satırına tıklamak (tablo, view ve materialized view için menüdeki "DDL'i göster") nesnenin `CREATE` metnini, açıklamalarıyla (`COMMENT ON`) birlikte salt okunur bir pencerede açar. **Kopyala** metni panoya yazar; **Yeni konsolda aç** metni nesnenin hedefinde yeni bir konsol sekmesinde açar, aktif sekmenin hedefi değişmez. Esc pencereyi kapatıp odağı gezgine verir.

Metin her açılışta sunucudan, kısa bir salt okunur transaction'da ve boş `search_path` ile okunur; bu yüzden adlar her zaman şemayla nitelikli yazılır ve metin başka bir veritabanında olduğu gibi çalıştırılabilir. Postgres'in tablo, sequence ve aggregate için hazır bir fonksiyonu olmadığından bu metinleri Tezgah üretir (kolonlar, constraint'ler, bölümlü tablo ve partition, foreign tablo, index'ler ve trigger'lar); diğer türler `pg_get_viewdef`, `pg_get_functiondef`, `pg_get_indexdef`, `pg_get_triggerdef` ile gelir. Metin `pg_dump`'ın yerine geçmez: sahiplik, `GRANT`/`REVOKE`, RLS ve policy'ler, storage parametreleri, tablespace ve sequence'in mevcut değeri yazılmaz. Nesne bu arada silinmişse uyarı ve **Katalogu yenile** düğmesi görünür.

## Konsol sekmeleri

Konsol sekmelerinin metni ve hedefi (bağlantı, veritabanı) yapılandırma dizinindeki `konsol/sekmeler.json` dosyasına yazılır ve Tezgah açılınca geri gelir; geri gelen sekmeler hiçbir sunucuya kendiliğinden bağlanmaz. Yazma kilidi ve sonuçlar dosyaya yazılmaz. Dosya düz metindir ve script'teki sırlar maskelenmez; POSIX'te `0600` izinle yazılır.

## Çalıştırma kayıtları

Her script çalıştırması (hatalı ve iptal edilenler dahil) yapılandırma dizinindeki `history/` altında aylık bir JSON Lines dosyasına (`2026-11.jsonl`) yazılır: script metni, hedef, mod, zamanlar, sonuç ve ifade başına özet. Satır verisi yazılmaz. Dizin macOS'ta `~/Library/Application Support/Tezgah/history`, Windows'ta `%APPDATA%\Tezgah\history`; script ekranındaki "Çalıştırma kayıtları klasörünü aç" bağlantısı onu açar.

Kayıtlar düz metindir ve script'teki sırlar (ör. `CREATE ROLE … PASSWORD '…'`) maskelenmez. Dosyalar POSIX'te yalnızca kullanıcının okuyabileceği izinle (`0600`) oluşturulur. Kayıtlar otomatik silinmez; aylık dosyalar elle silinebilir.

## Geliştirme

```sh
npm install
npm run dev        # Vite (5173) + tsx watch sunucu (5174); terminaldeki 5173 adresini açın
npm test           # core, server ve web testleri
npm run typecheck
npm run lint
npm run check      # typecheck + lint + test
npm run test:pg    # server testleri geçici bir gerçek Postgres'e karşı (embedded-postgres)
npm run build      # dist/web (Vite) + dist/server (tsup)
```

`npm install`, commit'ten önce typecheck ve lint çalıştıran `.githooks/pre-commit` hook'unu kurar.

Sunucu kodu değişince `tsx watch` sunucuyu yeniden başlatır ve yeni bir erişim anahtarı üretir; terminaldeki yeni adresi açın.

Gerçek Postgres'e karşı çalışan server testleri yalnızca `TEZGAH_TEST_PG_URL` tanımlıysa koşar; `npm run test:pg` bunu geçici bir sunucuyla kendisi yapar.

## Yayın

`main`'de `npm version <sürüm>` (sürüm commit'i ve `v<sürüm>` etiketi) ardından `git push --follow-tags`. Etiketi GitHub Actions'taki Release workflow'u yakalar: check, gerçek Postgres testleri ve build'den sonra npm'e provenance ile yayınlar. Kimlik doğrulama npm trusted publishing (OIDC) ile yapılır; token ya da OTP gerekmez.
