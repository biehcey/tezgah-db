# Tezgah

PostgreSQL için kişisel, yerel çalışan bir veritabanı yönetim aracı.

## Bağlantılar

**Bağlantı**:
Kullanıcının kaydettiği, sunucu düzeyindeki giriş: nereye, hangi kullanıcıyla, hangi ortam etiketiyle ve gerekiyorsa hangi tünelden ulaşılacağı. Tek bir veritabanına bağlı değildir.
_Avoid_: Data source, sunucu, connection string

**Veritabanı seçimi**:
Bir bağlantı altında sunucudaki veritabanlarından kullanıcının görünür kıldıkları ve her birinde görünür kıldığı şemalar.
_Avoid_: Scope, filtre

**Hedef**:
Bir script'in çalıştığı yer: bir bağlantı ile o bağlantıdaki bir veritabanının çifti.
_Avoid_: Oturum, context

**Ortam etiketi**:
Bir bağlantının hangi ortamı temsil ettiğini söyleyen sabit kümeden bir değer (`local`, `dev`, `test`, `staging`, `prod`), kullanıcının değiştirebildiği bir renkle birlikte. Özel güvenlik davranışını yalnızca `prod` tetikler; etiket opsiyoneldir.
_Avoid_: Ortam, environment, tag

**Tünel**:
Bir bağlantının sunucuya bir SSH sunucusu üzerinden ulaşma yolu. Bağlantı başına en fazla bir tanedir; o bağlantının tüm hedefleri onu paylaşır.
_Avoid_: SSH bağlantısı, port forward

**Bağlantı testi**:
Bir Bağlantının henüz kaydedilmemiş ayarlarıyla sunucuya ulaşılabildiğinin, giriş yapılabildiğinin ve veritabanlarının listelenebildiğinin adım adım sınanması. Hiçbir şey kaydetmez ve script çalıştırmaz; script'i geri alarak çalıştıran Deneme modundan ayrıdır.
_Avoid_: Bağlantı denemesi, ping, sağlık kontrolü

**Oturumluk şifre**:
Keychain'e kaydedilmeyen bir Bağlantının, ilk bağlanmada şifre penceresinden sorulan ve Tezgah kapanana kadar yalnızca süreç belleğinde tutulan şifresi. Bağlantı kesilince ya da düşünce unutulmaz; yalnızca sunucu reddedince (`28P01`) unutulur ve yeniden sorulur.
_Avoid_: Geçici şifre, önbellekteki şifre

**İçe aktarma adayı**:
İçe aktarma sırasında dış kaynaklardan (IntelliJ data source'ları, `.pgpass` satırları) çıkarılan, henüz kaydedilmemiş olası Bağlantı. Aynı sunucuya giden birden çok kaynak tek adayda birleşir; kullanıcı önizlemede seçtiği adayları Bağlantı olarak kaydeder.
_Avoid_: Data source, kayıt, satır

## Konsol

**Sekme**:
Konsolda bir hedefe bağlı çalışma alanı: ya bir script editörü (*konsol sekmesi*) ya da bir Tablo sekmesi. Metni/tablosu ve hedefi diske yazılır, Tezgah açılınca geri gelir ama bağlanmaz. Yazma kilidi sekme başınadır.
_Avoid_: Pencere, konsol (tek başına), editör

**Tablo sekmesi**:
Editörsüz, tek bir tabloya filtreli/sayfalı göz atan ve PK'lı tabloda düzenlemeye izin veren Sekme. Her sayfa kısa ayrı bir sorgudur; açık transaction tutmaz.
_Avoid_: Tablo editörü, veri görünümü

**Bekleyen değişiklik**:
Tablo sekmesinde yapılmış ama henüz uygulanmamış hücre düzenlemesi, satır ekleme ya da silme. Diske yazılmaz; uygulanınca SQL'e çevrilip Transaction modunda bir script olarak çalışır.
_Avoid_: Taslak, dirty satır, pending edit

**Katalog önbelleği**:
Bir hedefin görünür şemalarındaki tablo, view ve kolonların (tipleri, PK'ları ve tahmini satır sayılarıyla), FK'lerin, fonksiyonların (imzaları ve açıklamalarıyla), sequence, index ve trigger adlarının ve tip adlarının sunucu belleğindeki kopyası; tamamlama, gezgindeki Şema nesneleri ve "INSERT olarak kopyala"nın tip adları bundan beslenir. Nesnelerin DDL'ini tutmaz. Yalnızca kullanıcının o oturumdaki bir eylemiyle doldurulur; DDL'li script bitince ya da elle yenilenir.
_Avoid_: Metadata, şema önbelleği, introspection

**Tamamlama bağlamı**:
İmlecin bulunduğu yerin tamamlama açısından anlamı: ifade türü ve yuvası (ilişki adı beklenen yer, ifade/kolon beklenen yer, tip beklenen yer, `x.` sonrası, yalnızca anahtar kelime), o kapsamda görünen ilişkiler ve takma adları (CTE'ler, alt sorgular, ilişkili alt sorguda dıştakiler dahil). Metinden çıkarılır; katalog yalnızca adları ve kolonları doldurur. Tablo sekmesinin `WHERE`/`ORDER BY` kutularında örtük FROM o tablodur.
_Avoid_: Kapsam, scope, context

## Script çalıştırma

**Transaction dışı komut**:
Postgres'in bir transaction bloğu içinde çalıştırmayı reddettiği komut (ör. `VACUUM`, `CREATE INDEX CONCURRENTLY`). Etkisi anında kalıcıdır, geri alınamaz.
_Avoid_: Özel komut, non-tx

**Çalışacak aralık**:
Konsol sekmesinde Ctrl/Cmd+Enter'ın çalıştırdığı metin: seçim varsa seçim, yoksa imlecin bulunduğu (ya da imleçten önceki en yakın) ifade. Sunucuya tek başına bir script olarak gider; Çalıştırma modu yalnızca onun içeriğinden çıkar. Tüm script, editör metninin tamamı olan aralıktır.
_Avoid_: Seçili sorgu, current statement

**Çalıştırma modu**:
Bir script'in içeriğinden çıkarılan, nasıl çalışacağını belirleyen mod: *Transaction* (tüm ifadeler tek transaction'da, sonda commit veya rollback) *Autocommit* (script yalnızca transaction dışı komutlardan oluşur; her ifade anında kalıcı) ya da *Okuma* (tüm ifadeler okuma ifadesi; `BEGIN READ ONLY` ile çalışır, commit/rollback sorulmaz, transaction yalnızca sonuçtan daha fazla satır çekilebilsin diye açık kalır). Transaction dışı komutla diğer türleri karıştıran script çalıştırılamaz. Deneme modu bir çalıştırma modu değildir; Transaction modunun sonu her zaman rollback olan biçimidir.
_Avoid_: Transaction modu anahtarı, execution mode

**Deneme modu**:
Bir script'i Transaction modunda çalıştırıp sonunda her zaman geri alan, ne değişeceğini gösteren çalıştırma biçimi. Hiçbir şeyi kalıcı yazmaz; bu yüzden `prod` hedefinde yazma modu kapalıyken de kullanılabilir. Geri alınamayan yan etkileri (ilerleyen sequence'ler, dış sistemlere giden etkiler) vardır.
_Avoid_: Dry run, simülasyon, test çalıştırma

**Deneme farkı**:
Deneme modunda değişen satırların ve tablo şemalarının, tabloya göre gruplanmış önce/sonra görünümü. Satırlar PK ile eşlenir; aynı satıra birden çok ifade dokunursa ilk "önce" ile son "sonra" karşılaştırılır. PG18+ sunucu ve PK'lı tablo gerektirir; yoksa Yedek önizlemeye düşülür.
_Avoid_: Diff, değişiklik raporu

**Yedek önizleme**:
Deneme farkı alınamayan bir DML ifadesinin, ifade başına `RETURNING *` satırlarıyla gösterilmesi (UPDATE'te yeni hâl, INSERT'te eklenen, DELETE'te silinen satır). Neden düşüldüğü (eski sunucu, PK yok, ifadenin kendi `RETURNING`'i) yanında yazar.
_Avoid_: Fallback, basit önizleme

**Yazma kilidi**:
`prod` hedefinin salt okunur (🔒) ya da yazma modunda (🔓) olma durumu. Sekme ve hedef başınadır; sekmenin hedefi değişince ya da sekme diskten geri gelince kapalıdır ve tek tıkla değişir. Salt okunurken yazmayı Postgres reddeder; Autocommit script'i hiç gönderilmez. Bir kaza önleyicidir, güvenlik sınırı değildir.
_Avoid_: Salt okunur mod, read-only toggle, yazma izni

**Karar süresi**:
Transaction modunda script bittikten sonra commit veya rollback kararı için tanınan süre; dolunca transaction geri alınır. Okuma modunda aynı süre, karar sorulmadan açık kalan Okuma transaction'ının ömrüdür.
_Avoid_: Zaman aşımı, timeout

**Açık oturum**:
Bir sekmenin hedefte client tutan çalıştırması: script çalışıyor, karar bekliyor ya da Okuma transaction'ı açık. Hedef başına en fazla 5 açık oturum olabilir; sınırı aşan çalıştırma beklemeden reddedilir. Katalog okuma, iptal gibi kısa süreli sorgular açık oturum sayılmaz. Hedefin eş anlamlısı değildir.
_Avoid_: Bağlantı, client, session

**Sonuç alanı**:
Konsol sekmesinde editörün altındaki, Sonuç sekmelerini, Log'u, Değişiklikler'i ve Bildirimler'i aynı şeritte taşıyan, boyutlandırılabilir ve daraltılabilir panel. Çalıştırma bitince en anlamlı sekmeyi açar (hata → Log, Deneme → Değişiklikler, satır döndüren son ifade → onun Sonuç sekmesi, yoksa Log); kullanıcı çalışma sürerken sekme seçtiyse dokunmaz. Karar kartı ve bekletme göstergesi üstündeki Karar şeridinde, sekmeden bağımsız durur.
_Avoid_: Alt panel, output

**Sonuç sekmesi**:
Bir çalıştırmada satır döndüren her ifade için Sonuç alanında açılan, o ifadenin Sonuç grid'ini gösteren alt sekme. Bir Sekme değildir: diske yazılmaz, kapatılmaz; script yeniden çalıştırılınca hepsi silinir.
_Avoid_: Sonuç penceresi, sekme (tek başına)

**Sonuç grid'i**:
Bir ifadenin döndürdüğü satırları gösteren salt okunur tablo. İlk sayfa 500 satırdır; transaction açıkken (karar beklenirken ya da Okuma'da) sona kaydırdıkça ifadenin imlecinden 500'er satır daha yüklenir. Transaction kapanınca yüklenenler kalır, devamı çekilemez ve bu sonuçta yazar. En fazla 100.000 satır yüklenir ("Sınıra ulaşıldı, filtrele"). Hücre seçilir, aralık kopyalanır (başlıksız TSV; sağ tıkla seçili satırlar INSERT olarak), tam değer F2 ile açılır; değer düzenlenmez. NULL boş metinden ayrı gösterilir.
_Avoid_: Sonuç tablosu, result set, veri grid'i

**Sunucu bildirimi**:
Bir çalıştırma sırasında Postgres'in gönderdiği `NOTICE`/`WARNING`/`INFO`/`LOG`/`DEBUG` mesajı; geldiği ifadeyle birlikte Sonuç alanında gösterilir, Çalıştırma kaydına yazılmaz.
_Avoid_: Log, uyarı (tek başına), mesaj

**Çalıştırma kaydı**:
Bir script çalıştırmasının sonradan değiştirilmeyen kaydı: ne çalıştırıldı, hangi hedefte, nasıl sonuçlandı. Deneme modu ve hatalı çalıştırmalar da kaydedilir; çalıştırmanın döndürdüğü veriyi içermez.
_Avoid_: Geçmiş, log, audit log, denetim kaydı

**Sorgu geçmişi**:
Konsolda Ctrl/Cmd+Alt+E ya da hedef başlığındaki düğmeyle açılıp kapanan, Çalıştırma kayıtlarını yeniden eskiye listeleyen çekmece; editörü daraltmadan sağdan üste biner, Esc ve dışına tıklama kapatır. Bir kayda çift tıklamak metnini yeni bir Sekmede, kaydın hedefiyle açar. Panelin adıdır; içindeki her öğe bir Çalıştırma kaydıdır.
_Avoid_: Geçmiş kaydı, log

## Arayüz

**Arayüz tercihleri**:
Gezgin görünürlüğü ve genişliği, editör/sonuç oranı, Sonuç alanının daraltılmışlığı ve temanın bağlantı ayarlarından ayrı dosyada (`arayuz.json`) saklanan değerleri. Bozuk ya da eksikse varsayılanlarla açılır; okunup yazılması hiçbir veritabanına bağlanmaz.
_Avoid_: Ayarlar (tek başına), config

**Durum çubuğu**:
Uygulamanın en altındaki, etkin sekmenin hedefini ve ortam rozetini, transaction durumunu (Hazır, Çalışıyor, Karar bekleniyor, Okuma açık, Bağlı değil), son çalıştırmanın süresi ile satır sayısını, grid seçiminin özetini (hücre sayısı; sayısal hücrelerde kesin toplam ve ortalama), Tablo sekmesinde tahmini satır ile bekleyen değişiklik sayısını, kısa geri bildirimleri, kısayol sayfası düğmesini ve sürümü gösteren tek satır. Salt görüntüdür; Yazma kilidi burada değildir.
_Avoid_: Footer, alt bilgi, status bar

**Şema nesnesi**:
Gezginde bir şemanın altında türüne göre klasörlenen adlandırılmış nesne: tablo (bölümlü ve foreign dahil), görünüm, materialized view, fonksiyon (aggregate ve window dahil; her aşırı yükleme ayrı), prosedür, sequence; tablonun altında index ve trigger. Postgres'in kendi iç nesneleri (`pg_catalog`, FK'lerin iç trigger'ları) Şema nesnesi değildir. Gezginde yalnızca incelenir; oluşturulmaz, değiştirilmez.
_Avoid_: Obje, öğe, veritabanı nesnesi

**DDL görünümü**:
Bir Şema nesnesinin tanımını (`CREATE …` metni) salt okunur gösteren pencere; metin her açılışta sunucudan okunur. Tablonun tanımı kolonları, constraint'leri, index'leri, trigger'ları ve açıklamaları kapsar; sahiplik, yetkiler ve policy'ler dahil değildir, yani tam bir yedek değildir. Metni düzenlemek için "Yeni konsolda aç" ile bir Sekmeye geçilir.
_Avoid_: DDL sekmesi, script, kaynak kodu
