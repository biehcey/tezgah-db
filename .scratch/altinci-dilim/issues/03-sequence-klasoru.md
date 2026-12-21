# 03: Sequence'ler klasörü

Spec: [Klasörler (hikâyeler)](../spec.md#klasörler), [Arama ve tazelik](../spec.md#arama-ve-tazelik), [Katalog](../spec.md#katalog-core-saf), [Sunucu](../spec.md#sunucu), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Şemanın altında **Sequence'ler** klasörü görünür: şemanın bütün sequence'leri. Bir kolona bağlı olanların (serial / `OWNED BY` ya da identity) yanında soluk `tablo.kolon` yazar. Sağ tık menüsünde "Adı kopyala" var. Gezgin araması sequence'leri bulur. Sequence listesi Katalog önbelleğine girer; DDL'li script bitince ya da elle yenilenince güncellenir. Tıklama henüz bir şey açmaz (ticket 08).

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] server: görünür şemalarla sınırlı sequence sorgusu (şema, ad, sahip tablo ve kolon, identity mi; `pg_depend` `deptype` `a`/`i`), mevcut katalog yükleme ve sürüm mekanizmasından geçer.
- [ ] core: katalog sequence listesini satırlardan kurar; eksik alanlı satır atlanır; şema, ad sırası.
- [ ] core gezgin modeli: Sequence'ler klasörü, sahip etiketi, arama metni.
- [ ] web: klasör, soluk sahip etiketi, "Adı kopyala".
- [ ] Testler: core (liste kurma, sahipli/sahipsiz/identity, eksik satır); server, sahte Postgres ile (katalog yanıtında `sequenceler`); server, `describePg` ile (serial, identity ve bağımsız sequence doğru sahiple gelir); arayüz, sahte API ile (klasör, etiket, arama).

## Comments
