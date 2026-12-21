# 04: Tablonun altında Index'ler ve Trigger'lar

Spec: [Tablonun altı (hikâyeler)](../spec.md#tablonun-altı), [Arama ve tazelik](../spec.md#arama-ve-tazelik), [Katalog](../spec.md#katalog-core-saf), [Gezgin modeli](../spec.md#gezgin-modeli-core-saf), [Sunucu](../spec.md#sunucu), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Tablolar ve materialized view'lar, trigger'ı olan view'lar başında açma oku olan düğümler olur. Ok genişletir, satıra tıklamak yine Tablo sekmesini açar; ←/→ kapatıp açar, ↑/↓ çocuklar arasında gezer. Altında **Index'ler** (tablo ve materialized view; PK ve unique constraint'in index'i `PK` / `unique` işaretli) ve **Trigger'lar** (tablo ve view; FK'lerin iç trigger'ları yok) klasörleri; boş olan gizlenir. Index ve trigger menüsünde "Adı kopyala" var. Gezgin araması index ve trigger adlarını bulur ve eşleşmenin klasörünü, tablosunu ve şemasını açar. Tıklama henüz bir şey açmaz (ticket 07).

**Blocked by:** 01

**Status:** ready-for-agent

- [x] server: görünür şemalarla sınırlı index sorgusu (şema, ilişki, ad, kısıt türü `pk`/`unique`/yok) ve trigger sorgusu (şema, ilişki, ad; `tgisinternal` dışlanır); mevcut yükleme/sürüm mekanizması.
- [x] core: katalog index ve trigger listelerini kurar; eksik alanlı satır atlanır.
- [x] core gezgin modeli: tablo/matview/view çocuk klasörleri; trigger'sız view genişletilemez; arama düğümleri index ve trigger'ı ilişkisinin altında taşır.
- [x] web: açma oku ile satır tıklamasının ayrılması, klavye gezintisi, işaretler, "Adı kopyala".
- [x] Testler: core (çocuk klasörler, işaretler, boş klasör, trigger'sız view, aramanın index'e yol açması); server, sahte Postgres ile (katalog yanıtında `indexler`, `triggerlar`); server, `describePg` ile (PK/unique işareti doğru, FK iç trigger'ı gelmez, view'ın `INSTEAD OF` trigger'ı ve matview index'i gelir); arayüz, sahte API ile (ok genişletir, satır Tablo sekmesini açar, ←/→, arama yolu açar).

## Comments

- Sorgular `src/server/katalog-index-trigger.ts`'te (`indexesSql`, `triggersSql`); index sorgusu kısıtı index'in kendi tablosunda arar (FK de `conindid` taşır), exclusion index'i işaretsiz. Core: `Catalog.indexler` / `triggerlar` (şema, ilişki, ad sırasıyla), `CatalogRows`'ta isteğe bağlı satır listeleri; `SchemaObject.cocuklar` (isteğe bağlı: yoksa genişletilemez), `FolderKeys.childFolder` / `child`. Index'i ve trigger'ı olmayan tablo da genişletilebilir (spec'teki gibi her tablonun oku var), açılınca altı boş. Ok `<ad> içeriği` adlı, sekme sırasında olmayan ayrı düğme; klavyede satırın ←/→'ı açar/kapar. Trigger'da "Adı kopyala" yalnızca adı kopyalar (trigger şemaya değil tablosuna ait); spec'in Arayüz bölümüne yazıldı. Menü `onChildMenu` ile `SchemaChildRef` (şema, ilişki, tür, ad) alır; ticket 07'nin "DDL'i göster"i buraya eklenebilir.
