# 02: Fonksiyonlar ve Prosedürler klasörleri

Spec: [Klasörler (hikâyeler)](../spec.md#klasörler), [Menü](../spec.md#menü), [Arama ve tazelik](../spec.md#arama-ve-tazelik), [Katalog](../spec.md#katalog-core-saf), [Gezgin modeli](../spec.md#gezgin-modeli-core-saf), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Şemanın altında **Fonksiyonlar** (`f`, `a`, `w`; aggregate ve window işaretli) ve **Prosedürler** (`p`) klasörleri görünür. Her aşırı yükleme `ad(argümanlar)` etiketli ayrı bir düğümdür. `pg_catalog`'un fonksiyonları gezginde görünmez (tamamlamada yine çıkar). Sağ tık menüsünde "Adı kopyala" `şema.ad(kimlik argümanları)` kopyalar. Gezgin araması fonksiyonları adlarıyla bulur, argüman tiplerinde eşleşmez. Bu ticket'ta tıklama henüz bir şey açmaz (DDL görünümü ticket 06'da).

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] core + server: fonksiyon kaydı kimlik argümanlarını taşır (`pg_get_function_identity_arguments`); mevcut alanlar ve tamamlama değişmez.
- [ ] core gezgin modeli: Fonksiyonlar ve Prosedürler klasörleri; yalnızca görünür şemanın fonksiyonları; aşırı yükleme etiketi; aggregate/window işareti; arama metni yalnızca ad ve `şema.ad`.
- [ ] web: klasörler, işaretler ve fonksiyon/prosedür menüsünde "Adı kopyala" (tırnak gerektiren ad doğru tırnaklanır).
- [ ] Testler: core (dağılım, `pg_catalog` dışlanması, aşırı yükleme etiketi, işaretler, argümanla eşleşmeme); server, sahte Postgres ile (katalog yanıtında kimlik argümanları); arayüz, sahte API ile (klasörler, etiketler, "Adı kopyala" metni, arama).

## Comments
