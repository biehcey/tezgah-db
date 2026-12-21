# 03: Sequence'ler klasörü

Spec: [Klasörler (hikâyeler)](../spec.md#klasörler), [Arama ve tazelik](../spec.md#arama-ve-tazelik), [Katalog](../spec.md#katalog-core-saf), [Sunucu](../spec.md#sunucu), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Şemanın altında **Sequence'ler** klasörü görünür: şemanın bütün sequence'leri. Bir kolona bağlı olanların (serial / `OWNED BY` ya da identity) yanında soluk `tablo.kolon` yazar. Sağ tık menüsünde "Adı kopyala" var. Gezgin araması sequence'leri bulur. Sequence listesi Katalog önbelleğine girer; DDL'li script bitince ya da elle yenilenince güncellenir. Tıklama henüz bir şey açmaz (ticket 08).

**Blocked by:** 01

**Status:** ready-for-agent

- [x] server: görünür şemalarla sınırlı sequence sorgusu (şema, ad, sahip tablo ve kolon, identity mi; `pg_depend` `deptype` `a`/`i`), mevcut katalog yükleme ve sürüm mekanizmasından geçer.
- [x] core: katalog sequence listesini satırlardan kurar; eksik alanlı satır atlanır; şema, ad sırası.
- [x] core gezgin modeli: Sequence'ler klasörü, sahip etiketi, arama metni.
- [x] web: klasör, soluk sahip etiketi, "Adı kopyala".
- [x] Testler: core (liste kurma, sahipli/sahipsiz/identity, eksik satır); server, sahte Postgres ile (katalog yanıtında `sequenceler`); server, `describePg` ile (serial, identity ve bağımsız sequence doğru sahiple gelir); arayüz, sahte API ile (klasör, etiket, arama).

## Comments

- Katalog: `Catalog.sequenceler: CatalogSequence[]` (`{ sema, ad, sahip: { tablo, kolon, identity } | null }`); `CatalogRows.sequenceler` isteğe bağlı (verilmezse boş), mevcut `buildCatalog` çağıranları değişmez. Tablosu ya da kolonu eksik sahip `null` sayılır; şemasız/adsız satır atlanır.
- Gezgin modeli: `SchemaObject` artık `RelationObject | SequenceObject` birleşimi (`'sequence' in n` / `'iliski' in n` ile ayrılır); `SequenceObject.sahipEtiketi` `tablo.kolon` ya da `null`. Sahip etiketi aramaya girmez (spec: ad ve `şema.ad`).
- Arayüz: menü `onSequenceMenu` ile App'te (`sequenceMenu`), şimdilik yalnızca "Adı kopyala" (`identSql` ile nitelikli ad); "DDL'i göster" ve tıklama ticket 08'de. Sahip etiketi `nesne-isareti` stiliyle; üzerine gelince identity mi `OWNED BY` mı yazar. Klasör ikonu `ListOrdered`.
- `describePg` testi (`src/server/katalog-sequenceler.test.ts`) `npm run test:pg` ile gerçek Postgres'te geçti (serial, `OWNED BY`, identity, bağımsız).
