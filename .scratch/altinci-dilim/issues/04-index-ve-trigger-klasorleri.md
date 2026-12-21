# 04: Tablonun altında Index'ler ve Trigger'lar

Spec: [Tablonun altı (hikâyeler)](../spec.md#tablonun-altı), [Arama ve tazelik](../spec.md#arama-ve-tazelik), [Katalog](../spec.md#katalog-core-saf), [Gezgin modeli](../spec.md#gezgin-modeli-core-saf), [Sunucu](../spec.md#sunucu), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Tablolar ve materialized view'lar, trigger'ı olan view'lar başında açma oku olan düğümler olur. Ok genişletir, satıra tıklamak yine Tablo sekmesini açar; ←/→ kapatıp açar, ↑/↓ çocuklar arasında gezer. Altında **Index'ler** (tablo ve materialized view; PK ve unique constraint'in index'i `PK` / `unique` işaretli) ve **Trigger'lar** (tablo ve view; FK'lerin iç trigger'ları yok) klasörleri; boş olan gizlenir. Index ve trigger menüsünde "Adı kopyala" var. Gezgin araması index ve trigger adlarını bulur ve eşleşmenin klasörünü, tablosunu ve şemasını açar. Tıklama henüz bir şey açmaz (ticket 07).

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] server: görünür şemalarla sınırlı index sorgusu (şema, ilişki, ad, kısıt türü `pk`/`unique`/yok) ve trigger sorgusu (şema, ilişki, ad; `tgisinternal` dışlanır); mevcut yükleme/sürüm mekanizması.
- [ ] core: katalog index ve trigger listelerini kurar; eksik alanlı satır atlanır.
- [ ] core gezgin modeli: tablo/matview/view çocuk klasörleri; trigger'sız view genişletilemez; arama düğümleri index ve trigger'ı ilişkisinin altında taşır.
- [ ] web: açma oku ile satır tıklamasının ayrılması, klavye gezintisi, işaretler, "Adı kopyala".
- [ ] Testler: core (çocuk klasörler, işaretler, boş klasör, trigger'sız view, aramanın index'e yol açması); server, sahte Postgres ile (katalog yanıtında `indexler`, `triggerlar`); server, `describePg` ile (PK/unique işareti doğru, FK iç trigger'ı gelmez, view'ın `INSTEAD OF` trigger'ı ve matview index'i gelir); arayüz, sahte API ile (ok genişletir, satır Tablo sekmesini açar, ←/→, arama yolu açar).

## Comments
