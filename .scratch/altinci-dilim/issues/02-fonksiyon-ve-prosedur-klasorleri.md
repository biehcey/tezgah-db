# 02: Fonksiyonlar ve Prosedürler klasörleri

Spec: [Klasörler (hikâyeler)](../spec.md#klasörler), [Menü](../spec.md#menü), [Arama ve tazelik](../spec.md#arama-ve-tazelik), [Katalog](../spec.md#katalog-core-saf), [Gezgin modeli](../spec.md#gezgin-modeli-core-saf), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Şemanın altında **Fonksiyonlar** (`f`, `a`, `w`; aggregate ve window işaretli) ve **Prosedürler** (`p`) klasörleri görünür. Her aşırı yükleme `ad(argümanlar)` etiketli ayrı bir düğümdür. `pg_catalog`'un fonksiyonları gezginde görünmez (tamamlamada yine çıkar). Sağ tık menüsünde "Adı kopyala" `şema.ad(kimlik argümanları)` kopyalar. Gezgin araması fonksiyonları adlarıyla bulur, argüman tiplerinde eşleşmez. Bu ticket'ta tıklama henüz bir şey açmaz (DDL görünümü ticket 06'da).

**Blocked by:** 01

**Status:** ready-for-agent

- [x] core + server: fonksiyon kaydı kimlik argümanlarını taşır (`pg_get_function_identity_arguments`); mevcut alanlar ve tamamlama değişmez.
- [x] core gezgin modeli: Fonksiyonlar ve Prosedürler klasörleri; yalnızca görünür şemanın fonksiyonları; aşırı yükleme etiketi; aggregate/window işareti; arama metni yalnızca ad ve `şema.ad`.
- [x] web: klasörler, işaretler ve fonksiyon/prosedür menüsünde "Adı kopyala" (tırnak gerektiren ad doğru tırnaklanır).
- [x] Testler: core (dağılım, `pg_catalog` dışlanması, aşırı yükleme etiketi, işaretler, argümanla eşleşmeme); server, sahte Postgres ile (katalog yanıtında kimlik argümanları); arayüz, sahte API ile (klasörler, etiketler, "Adı kopyala" metni, arama).

## Comments

- Katalog alanı `CatalogFunction.kimlikArgumanlari` (sunucu satırında `kimlik_argumanlari`). Gerçek Postgres testi gösterdi ki `pg_get_function_identity_arguments` `OUT` argümanları `OUT c integer` olarak bırakır (yalnızca `DEFAULT`'lar düşer); Postgres `DROP`/`COMMENT ON FUNCTION`'da bunları yok saydığı için kopyalanan metin geçerli bir imzadır. Spec'in Katalog bölümüne yazıldı.
- Core: `SchemaObject` artık `RelationObject | FunctionObject` birleşimi (ayırt edici: `iliski` / `fonksiyon` alanı); `FunctionObject.ad` çıplak ad (arama yalnızca bununla), `etiket` `ad(argümanlar)`. `objectLabel` düğümün etiketini verir; düğüm anahtarı da bununla kurulur, böylece aşırı yüklemeler ayrı düğümdür. `ObjectMark` `aggregate` / `window` ile genişledi; "Adı kopyala" metni `functionCopyName` (`identSql` ile). `pg_catalog`'un fonksiyonları `schemaFolders`'ta dışlanır; tamamlama katalogu değişmeden kullanır.
- Web: fonksiyon ikonu `SquareFunction`, prosedür ikonu `Workflow`; satırda soluk `aggregate` / `window`. Menü yalnızca "Adı kopyala" (DDL'i göster ticket 06'da). Tıklama bir şey açmaz.
