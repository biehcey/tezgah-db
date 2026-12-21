# 01: Şema altında ilişki klasörleri

Spec: [Solution](../spec.md#solution), [Klasörler (hikâyeler)](../spec.md#klasörler), [Gezgin modeli](../spec.md#gezgin-modeli-core-saf), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Gezginde bir şema açılınca ilişkileri artık düz bir liste olarak değil, **Tablolar** (`r`, `p`, `f`; bölümlü ve foreign tablo işaretli, tahmini satır sayısı bugünkü gibi), **Görünümler** ve **Materialized view'lar** klasörlerinde görürüm. Her klasör başlığında nesne sayısı yazar, boş klasör gizlenir; şemada hiç ilişki yoksa "Bu şemada nesne yok." yazar. Klasörler mevcut Katalog önbelleğiyle kurulur; sunucuya değişiklik gerekmez. Tablo, view ve materialized view'a tıklamak bugünkü gibi Tablo sekmesini açar, sağ tık menüsü bugünkü gibidir. Gezgin araması klasörlerin içinde bulur ve eşleşmenin klasörünü açar.

Önce ön düzenleme: şemanın alt ağacını (bugün gezgin bileşeninin içinde çizilen tablo listesi) davranış değiştirmeden ayrı bir bileşene çıkar; mevcut gezgin testleri yeşil kalır. Sonraki ticket'lar klasörleri bu bileşene ekler.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Ön düzenleme: şema alt ağacı ayrı bileşen; davranış ve mevcut testler değişmez (ayrı commit).
- [x] core gezgin modülü: katalog + şema adından sıralı klasör ağacı kuran saf fonksiyon (tür, başlık, sayı, nesneler; boş klasörsüz; klasör sırası spec'teki gibi). Sonraki türler (fonksiyon, sequence, index, trigger) eklenebilecek biçimde.
- [x] core: arama düğümleri bu ağaçtan üretilir (ad ve `şema.ad`); mevcut ağaç arama fonksiyonu değişmez.
- [x] web: klasör düğümleri mevcut aç/kapa durumu ve anahtar şemasıyla; başlıkta sayı; tür başına ikon; bölümlü/foreign işareti; klavyeyle ↑/↓ ve ←/→ klasörlerde çalışır.
- [x] web: "Bu şemada tablo yok." metni "Bu şemada nesne yok." olur.
- [x] Testler: core (tür dağılımı, sıra, sayı, boş klasörün gizlenmesi, bölümlü/foreign işareti, arama düğümleri); arayüz, sahte API ile (klasörler sayılarıyla görünür, boşlar gizli, tabloya tıklayınca Tablo sekmesi açılır, arama klasörü açar).

## Comments

- Ön düzenleme e04e3a9'da (`SemaNesneleri` bileşeni, düğüm anahtarları `gezgin/anahtarlar.ts`'te). Core: `schemaFolders` (klasörler), `folderSearchNodes` (arama düğümleri; anahtarları arayüz `FolderKeys` ile verir). Klasörler kapalı başlar (spec'in Arayüz bölümüne yazıldı); klasör başlığı aramada eşleşmez, yalnızca altındaki eşleşmeyle açılır. Bölümlü/foreign işareti satırda soluk `bölümlü` / `foreign` metni.
