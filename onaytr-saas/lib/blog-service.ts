import prisma from "@/lib/db";
import { buildServiceSeoSlug, formatServiceDisplayName, getBrandName } from "@/lib/seo-utils";

export interface PublicBlogItem {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  contentHtml: string;
  coverImageUrl: string | null;
  metaTitle: string | null;
  metaDescription: string | null;
  focusKeyword: string | null;
  readingTimeMins: number;
  isPillarPage: boolean;
  publishedAt: string;
  updatedAt: string;
  viewCount: number;
  faqJson: Array<{ q: string; a: string }>;
  author: {
    name: string;
    jobTitle: string | null;
    credentials: string | null;
  };
  categories: Array<{ id: string; name: string; slug: string }>;
  relatedServiceCode: string | null;
}

let seedPromise: Promise<void> | null = null;

export async function ensureInitialBlogsSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = seedInitialBlogsInner().catch((err) => {
    console.error("[BLOG_SEED_ERROR]", err);
    seedPromise = null;
  });
  return seedPromise;
}

async function seedInitialBlogsInner(): Promise<void> {
  const existingCount = await prisma.blogPost.count();
  if (existingCount > 0) return;

  const brandName = await getBrandName();

  const author = await prisma.author.upsert({
    where: { slug: "dijital-guvenlik-editoru" },
    create: {
      name: `${brandName} Dijital Güvenlik Editörü`,
      slug: "dijital-guvenlik-editoru",
      jobTitle: "Siber Güvenlik & Telekomünikasyon Doğrulama Uzmanı",
      credentials: "KVKK Veri Gizliliği & SaaS QA Otomasyon Araştırmacısı",
      bio: `${brandName} teknik içerik kurulunda dijital mahremiyet, global operatör SMS teslimat oranları ve API doğrulama mimarileri üzerine kapsamlı rehberler hazırlar.`,
    },
    update: {},
  });

  const catGuides = await prisma.blogCategory.upsert({
    where: { slug: "sms-onay-rehberleri" },
    create: {
      name: "SMS Onay Rehberleri",
      slug: "sms-onay-rehberleri",
      pillarSummary: "WhatsApp, Telegram ve sosyal medya hesapları için adım adım sanal numara doğrulama kılavuzları.",
    },
    update: {},
  });

  const catPrivacy = await prisma.blogCategory.upsert({
    where: { slug: "dijital-gizlilik" },
    create: {
      name: "Dijital Gizlilik & Güvenlik",
      slug: "dijital-gizlilik",
      pillarSummary: "Kişisel telefon numaranızı spam ve veri sızıntılarından koruma stratejileri.",
    },
    update: {},
  });

  const catAi = await prisma.blogCategory.upsert({
    where: { slug: "yapay-zeka-onay" },
    create: {
      name: "Yapay Zeka & Global Servisler",
      slug: "yapay-zeka-onay",
      pillarSummary: "ChatGPT, Claude AI ve global dijital servislerde telefon doğrulama çözümleri.",
    },
    update: {},
  });

  await prisma.blogCategory.upsert({
    where: { slug: "saas-api" },
    create: {
      name: "Geliştirici & Bayi API",
      slug: "saas-api",
      pillarSummary: "Yazılım QA test otomasyonu ve toplu SMS doğrulama API entegrasyon rehberleri.",
    },
    update: {},
  });

  const initialPosts = [
    {
      slug: "whatsapp-sanal-numara-alma-ve-kod-gelmiyor-cozumu",
      title: "WhatsApp & WhatsApp Business Sanal Numara Alma Rehberi (Kod Gelmiyor Çözümü)",
      focusKeyword: "whatsapp sanal numara alma",
      metaTitle: `WhatsApp Sanal Numara Alma & SMS Onay Rehberi | ${brandName}`.slice(0, 60),
      metaDescription:
        "Kişisel hattınızı paylaşmadan WhatsApp ve WhatsApp Business sanal numara alma adımları, en yüksek onay oranlı ülke kodları ve kod gelmeme çözümü.",
      excerpt:
        "İş ve özel iletişiminizi ayırmak için fiziksel SIM kart satın almadan WhatsApp ve WhatsApp Business kurmanın en güvenli yolunu, ülke kodu seçim tablosuyla inceleyin.",
      coverImageUrl: "https://images.unsplash.com/photo-1614741118887-7a4ee193a5fa?w=1200&auto=format&fit=crop&q=80",
      isPillarPage: true,
      readingTimeMins: 6,
      blogCategoryId: catGuides.id,
      relatedServiceCode: "whatsapp",
      embeddedServicesJson: ["whatsapp", "telegram"],
      contentHtml: `<p><strong>Kısa Uzman Yanıtı:</strong> Kişisel cep telefonu numaranızı iş müşterileriyle veya açık platformlarla paylaşmadan ikinci bir WhatsApp ya da WhatsApp Business hesabı açmak için fiziksel SIM havuzuna bağlı bir <strong>sanal numara</strong> tahsis edebilirsiniz. Doğrulama başarı oranı en yüksek ülkeler sırasıyla <strong>İngiltere (+44)</strong>, <strong>Hollanda (+31)</strong> ve <strong>Almanya (+49)</strong> operatör hatlarıdır; SMS kodu 3 dakika içinde ulaşmazsa siparişinizi tek tıkla iptal edip bakiyenizi anında geri alabilirsiniz.</p>

<h2>Neden WhatsApp Business İçin Sanal Numara Tercih Ediliyor?</h2>
<p>E-ticaret mağazaları, sosyal medya danışmanları, teknik destek ekipleri ve freelancer çalışanlar için kişisel telefon numarasını herkese açık profil biyografilerine yazmak ciddi bir güvenlik ve mahremiyet riski oluşturur. Mesai saatleri dışında gelen aramalar, pazarlama veri tabanlarına sızan numaralar ve spam mesajlar hem iş verimliliğini düşürür hem de KVKK kapsamında kişisel veri kontrolünü zorlaştırır.</p>
<p>Yeni bir fiziksel hat çıkartmak ise yıllık vergi yükümlülükleri, taahhütlü faturalar ve ikinci bir cihaz taşıma zorunluluğu anlamına gelir. Oysa <a href='/whatsapp-numara-alma'>WhatsApp sanal numara alma</a> altyapısı sayesinde tek bir akıllı telefonda hem normal WhatsApp uygulamasını kişisel hattınızla hem de WhatsApp Business uygulamasını kurumsal sanal numaranızla aynı anda kullanabilirsiniz.</p>

[service:whatsapp]

<h2>WhatsApp Doğrulamasında En Yüksek Başarı Oranlı Ülkeler Tablosu</h2>
<p>Her ülkenin GSM operatör filtreleri ve WhatsApp güvenlik algoritmalarıyla uyumu aynı değildir. Ucuz VoIP aralıkları yerine gerçek şebeke sinyali üreten Avrupa hatları hem kodun saniyeler içinde düşmesini hem de hesabın uzun ömürlü kalmasını sağlar:</p>
<table>
  <thead>
    <tr>
      <th>Ülke &amp; Alan Kodu</th>
      <th>Ortalama SMS Süresi</th>
      <th>WhatsApp Business Uyumu</th>
      <th>Önerilen Kullanım Senaryosu</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>İngiltere (+44)</td>
      <td>3 – 12 saniye</td>
      <td>Çok Yüksek (Prestijli)</td>
      <td>Kurumsal müşteri destek hattı ve global e-ticaret</td>
    </tr>
    <tr>
      <td>Hollanda (+31)</td>
      <td>4 – 15 saniye</td>
      <td>Çok Yüksek</td>
      <td>Avrupa odaklı dijital ajans ve ikinci kişisel hesap</td>
    </tr>
    <tr>
      <td>Almanya (+49)</td>
      <td>5 – 18 saniye</td>
      <td>Yüksek</td>
      <td>Uzun süreli kiralık veya tek kullanımlık işletme hesabı</td>
    </tr>
    <tr>
      <td>ABD / Kanada (+1)</td>
      <td>5 – 20 saniye</td>
      <td>Orta – Yüksek</td>
      <td>Global SaaS ve yazılım QA test senaryoları</td>
    </tr>
  </tbody>
</table>

<h2>Adım Adım WhatsApp SMS Onay Kodu Nasıl Alınır?</h2>
<p>Doğrulama sürecinde zaman aşımı yaşamamak için uygulamayı numarayı satın almadan hemen önce hazır konuma getirmeniz önerilir. Aşağıdaki dört adımı sırasıyla uyguladığınızda ortalama 15 saniye içinde hesabınız aktif hale gelir:</p>
<ol>
  <li>Telefonunuza <strong>WhatsApp Business</strong> (veya ikinci profil özelliğini kullanarak standart WhatsApp) uygulamasını indirin ve ülke kodu alanını boş bırakacak şekilde numara giriş ekranında bekleyin.</li>
  <li>Panelden <strong>WhatsApp</strong> servisini ve stok durumu yüksek bir ülkeyi (örneğin İngiltere +44 veya Hollanda +31) seçerek numarayı tahsis edin.</li>
  <li>Ekranda beliren telefon numarasını ülke koduyla birlikte uygulamaya yapıştırın ve SMS gönder butonuna dokunun.</li>
  <li>Canlı sipariş ekranına otomatik düşen 6 haneli doğrulama kodunu girin; ardından hemen uygulama içinden <strong>İki Adımlı Doğrulama (PIN)</strong> korumasını etkinleştirin.</li>
</ol>

<h2>WhatsApp SMS Onay Kodu Gelmiyor Hatası ve Kesin Çözümü</h2>
<p>Bazen hedef uygulamanın güvenlik duvarı cihazınızın IP adresi ile seçtiğiniz ülke kodu arasındaki uyumsuzluğu şüpheli görebilir veya ilgili GSM operatöründe anlık yoğunluk yaşanabilir. Eğer 3 dakika içinde panelinize doğrulama mesajı yansımazsa aynı numarada ısrar etmek yerine şu teknik adımları izleyin:</p>
<ul>
  <li><strong>Anında İptal ve Otomatik İade:</strong> Sipariş ekranındaki iptal butonunu kullanarak işlemi sonlandırın. Tahsil edilen tutar kesintisiz olarak hesabınıza geri yüklenir.</li>
  <li><strong>Farklı Operatör / Ülke Seçimi:</strong> Üst üste aynı ülke kodundan deneme yapmak yerine alternatif bir Avrupa ülkesine (+31 Hollanda veya +48 Polonya gibi) geçiş yapın.</li>
  <li><strong>Uygulama Önbelleği ve Ağ Temizliği:</strong> Daha önce çok sayıda başarısız deneme yaptıysanız WhatsApp uygulamasını kapatıp hücresel veri üzerinden temiz bir oturumla kodu talep edin.</li>
</ul>

<h2>Hesap Kalıcılığı İçin İki Adımlı Doğrulama (2FA) ve Kiralık Hat Seçeneği</h2>
<p>Tek kullanımlık sanal numaralar yalnızca ilk kurulum esnasındaki aktivasyon SMS'ini almak üzere tasarlanmıştır. Telefonunuzu sıfırladığınızda veya uygulamayı silip yeniden yüklediğinizde aynı numaraya tekrar ihtiyaç duyma ihtimaliniz varsa <a href='/numara-kiralama'>süreli sanal numara kiralama</a> servisini tercih etmeniz gerekir. Ayrıca kurulum biter bitmez WhatsApp <em>Ayarlar → Hesap → İki Adımlı Doğrulama</em> menüsünden kendinize özel 6 haneli bir güvenlik PIN kodu ve kurtarma e-posta adresi tanımlamanız, hesabınızı yetkisiz erişimlere karşı koruma altına alır.</p>`,
      faqJson: [
        {
          q: "WhatsApp sanal numara alırken SMS kodu gelmezse ücret kesilir mi?",
          a: "Hayır. Doğrulama kodu panelinize ulaşmadığında 3. dakikadan itibaren siparişi tek tıkla iptal edebilir veya süre sonunda sistemin otomatik iptal etmesini bekleyebilirsiniz; bakiye kesintisiz olarak hesabınıza iade edilir.",
        },
        {
          q: "Tek kullanımlık numara ile açılan WhatsApp hesabı ne kadar süre açık kalır?",
          a: "Uygulamayı cihazınızdan silmediğiniz, kullanım koşullarını ihlal eden toplu spam mesaj göndermediğiniz ve İki Adımlı Doğrulama (2FA) PIN kodunuzu aktif tuttuğunuz sürece hesabınızı uzun süreli kullanabilirsiniz.",
        },
        {
          q: "Aynı telefonda iki farklı WhatsApp hesabı kullanabilir miyim?",
          a: "Evet. Kişisel hattınızı standart WhatsApp uygulamasında tutarken, aldığınız sanal numarayı resmi WhatsApp Business uygulamasında kurarak tek cihazda iki bağımsız hesap yönetebilirsiniz.",
        },
        {
          q: "Uzun vadeli kurumsal kullanım için tek kullanımlık mı yoksa kiralık numara mı seçmeliyim?",
          a: "Cihaz değişikliği veya yeniden kurulum durumunda aynı numaraya tekrar doğrulama SMS'i alabilmek istiyorsanız haftalık veya aylık sanal numara kiralama seçeneği en güvenli çözümdür.",
        },
      ],
    },
    {
      slug: "telegram-sanal-numara-ile-ikinci-hesap-ve-gizlilik-rehberi",
      title: "Telegram Sanal Numara ile Numarasız İkinci Hesap Açma ve Gizlilik Rehberi",
      focusKeyword: "telegram sanal numara",
      metaTitle: `Telegram Sanal Numara Alma & Gizli Hesap Rehberi | ${brandName}`.slice(0, 60),
      metaDescription:
        "Kendi telefon numaranızı ifşa etmeden Telegram ikinci hesap açma, gizlilik ayarları, ülke seçimi ve anlık SMS onay kodu alma kılavuzu.",
      excerpt:
        "Topluluk yönetimi, kripto/yazılım kanalları ve iş iletişimi için kendi SIM kartınızı açık etmeden Telegram hesabı kurmanın tüm teknik adımları.",
      coverImageUrl: "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=1200&auto=format&fit=crop&q=80",
      isPillarPage: true,
      readingTimeMins: 5,
      blogCategoryId: catPrivacy.id,
      relatedServiceCode: "telegram",
      embeddedServicesJson: ["telegram", "whatsapp"],
      contentHtml: `<p><strong>Kısa Uzman Yanıtı:</strong> Telegram uygulaması telefon numarası olmadan kayıt olmaya izin vermez; ancak kendi kişisel SIM kartınızı paylaşmak yerine <a href='/telegram-numara-alma'>Telegram sanal numara</a> servisiyle saniyeler içinde bağımsız bir hesap oluşturabilirsiniz. Hesabı açtıktan hemen sonra <em>Gizlilik ve Güvenlik</em> menüsünden telefon numarası görünürlüğünü "Hiç Kimse" olarak ayarlayıp bulut parolası (2FA) eklediğinizde tam anonimlik ve maksimum hesap güvenliği sağlarsınız.</p>

<h2>Telegram'da Kişisel Numara Kullanmanın Gizlilik Riskleri</h2>
<p>Binlerce üyeli açık Telegram gruplarına, yazılım topluluklarına veya finans kanallarına katıldığınızda rehber eşitlemesi açık unutulduğunda gerçek telefon numaranız yabancı kişilerin ekranına düşebilir. Kişisel numaranızın sosyal medya kullanıcı adınızla eşleşmesi, istenmeyen reklam mesajlarından kimlik avı (phishing) girişimlerine kadar pek çok siber güvenlik riskini beraberinde getirir.</p>
<p>Telegram'ın resmi mobil ve masaüstü istemcileri aynı uygulama içinde 3 farklı hesaba kadar (Premium'da 4 hesap) eşzamanlı oturum açmayı destekler. Bu sayede iş kanallarınızı, açık topluluk üyeliklerinizi ve aile/arkadaş iletişiminizi sanal numara ile tamamen birbirinden izole edebilirsiniz.</p>

[service:telegram]

<h2>Telegram SMS Doğrulaması İçin Ülke ve İstemci Uyum Tablosu</h2>
<p>Telegram son güncellemeleriyle birlikte masaüstü (Telegram Desktop / Web) üzerinden yapılan ilk kayıt denemelerinde mobil uygulamaya kıyasla daha katı SMS filtreleri uygulamaktadır. Kodu tek seferde almak için aşağıdaki tabloya göre resmi mobil uygulamadan istek göndermeniz kritik önem taşır:</p>
<table>
  <thead>
    <tr>
      <th>İstemci / Platform</th>
      <th>SMS Kod Gönderim Durumu</th>
      <th>Önerilen Ülke Kodları</th>
      <th>Başarı Oranı</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Telegram iOS / Android Resmi Uygulama</td>
      <td>Doğrudan SMS gönderir</td>
      <td>İngiltere (+44), Hollanda (+31), Polonya (+48)</td>
      <td>Çok Yüksek</td>
    </tr>
    <tr>
      <td>Telegram Desktop (Windows / macOS)</td>
      <td>Önce "Diğer cihaza kod gönderildi" uyarısı verebilir</td>
      <td>Önce mobilde açıp QR ile masaüstüne bağlayın</td>
      <td>Mobille Birlikte Tam Uyum</td>
    </tr>
    <tr>
      <td>Telegram X / Üçüncü Taraf İstemciler</td>
      <td>Operatör doğrulaması kısıtlı olabilir</td>
      <td>Resmi uygulama tercih edilmelidir</td>
      <td>Orta</td>
    </tr>
  </tbody>
</table>

<h2>Kurulum Sonrası Zorunlu 3 Güvenlik Ayarı</h2>
<p>Sanal numarayla yeni Telegram hesabınıza giriş yaptıktan sonraki ilk 2 dakika içinde aşağıdaki üç ayarı tamamlamanız hesabınızın güvenliğini kalıcı hale getirir:</p>
<ul>
  <li><strong>İki Adımlı Doğrulama (Bulut Parolası):</strong> <em>Ayarlar → Gizlilik ve Güvenlik → İki Adımlı Doğrulama</em> adımlarını izleyerek güçlü bir parola ve kurtarma e-postası belirleyin.</li>
  <li><strong>Numara Gizleme:</strong> Aynı menüdeki <em>Telefon Numarası → Telefon numaramı kimler görebilir?</em> seçeneğini <strong>Hiç Kimse</strong>, <em>Beni numaramla kimler bulabilir?</em> seçeneğini ise <strong>Kişilerim</strong> yapın.</li>
  <li><strong>Kullanıcı Adı (@username) Tanımlama:</strong> İnsanların sizinle telefon numarası istemeden iletişim kurabilmesi için benzersiz bir kullanıcı adı belirleyin.</li>
</ul>`,
      faqJson: [
        {
          q: "Telegram kodu SMS yerine 'diğer cihazınıza gönderildi' diyorsa ne yapmalıyım?",
          a: "Bu uyarı genellikle masaüstü bilgisayardan kayıt olmaya çalıştığınızda veya o numara daha önce başka bir kullanıcı tarafından açılmışsa çıkar. Siparişi hemen iptal edip ücretsiz bakiye iadesi alarak resmi mobil uygulama üzerinden farklı bir ülke numarası deneyin.",
        },
        {
          q: "Telegram sanal numaramı gruptaki diğer üyeler görebilir mi?",
          a: "Gizlilik ayarlarından telefon numarası görünürlüğünü 'Hiç Kimse' yaptığınız andan itibaren yöneticiler dahil hiçbir grup üyesi sanal numaranızı göremez.",
        },
        {
          q: "Masaüstü bilgisayarda kullanmak için nasıl giriş yapmalıyım?",
          a: "Hesabı ilk olarak telefonunuzdaki Telegram uygulamasında sanal numarayla doğrulayın, ardından bilgisayarınızdaki Telegram Desktop ekranındaki QR kodu telefonunuzdan okutarak saniyeler içinde oturum açın.",
        },
      ],
    },
    {
      slug: "chatgpt-openai-ve-claude-ai-telefon-dogrulama-rehberi",
      title: "ChatGPT (OpenAI) ve Claude AI Telefon Doğrulama Rehberi: Yurt Dışı Sanal Numara",
      focusKeyword: "claude sms onay",
      metaTitle: `ChatGPT & Claude AI SMS Onay Rehberi | ${brandName}`.slice(0, 60),
      metaDescription:
        "Claude AI, ChatGPT ve OpenAI API hesaplarında telefon doğrulama engellerini aşmak için en hızlı çalışan ülke kodları ve anlık SMS onay rehberi.",
      excerpt:
        "Yapay zeka araçlarına ve geliştirici API konsollarına kayıt olurken karşılaşılan bölge ve operatör kısıtlamalarını güvenilir global sanal numaralarla çözün.",
      coverImageUrl: "https://images.unsplash.com/photo-1677442136019-21780ecad995?w=1200&auto=format&fit=crop&q=80",
      isPillarPage: true,
      readingTimeMins: 5,
      blogCategoryId: catAi.id,
      relatedServiceCode: "openai",
      embeddedServicesJson: ["openai", "claudeai", "google"],
      contentHtml: `<p><strong>Kısa Uzman Yanıtı:</strong> Anthropic Claude AI, OpenAI geliştirici platformu ve bazı global yapay zeka servisleri kayıt veya API anahtarı oluşturma aşamasında VoIP numaraları reddeden sıkı bir SMS doğrulaması uygular. Fiziksel şebeke altyapılı <strong>İngiltere (+44)</strong>, <strong>Hollanda (+31)</strong> veya <strong>Almanya (+49)</strong> sanal numaralarıyla hem <a href='/claude-sms-onay'>Claude SMS onay</a> hem de <a href='/openai-numara-alma'>OpenAI numara alma</a> işlemlerini saniyeler içinde tamamlayabilirsiniz.</p>

<h2>Yapay Zeka Platformları Neden Bazı Telefon Numaralarını Reddeder?</h2>
<p>Büyük dil modeli (LLM) sağlayıcıları, ücretsiz API kredilerinin suistimal edilmesini ve otomatik bot çiftliklerini engellemek amacıyla kayıt sırasında girilen telefon numarasının HLR/operatör tipini gerçek zamanlı sorgular. İnternette herkese açık ücretsiz SMS sitelerinde paylaşılan numaralar binlerce kez denendiği için anında "Bu numara kullanılamaz" uyarısıyla engellenir.</p>
<p>Geliştiriciler, ajanslar ve kurumsal ekipler ise test ortamlarını kişisel cep telefonlarına bağlamak istemez. Size özel tahsis edilen tek kullanımlık SIM tabanlı sanal numaralar daha önce ilgili serviste tüketilmemiş temiz havuzdan seçildiği için doğrulama adımını tek seferde geçmenizi sağlar.</p>

[service:openai]

<h2>Yapay Zeka Servisleri İçin Ülke Seçim Karşılaştırması</h2>
<table>
  <thead>
    <tr>
      <th>Platform</th>
      <th>En Uyumlu Ülkeler</th>
      <th>Ortalama Kod Teslimatı</th>
      <th>Önemli İpucu</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Claude AI (Anthropic)</td>
      <td>İngiltere (+44), Almanya (+49), ABD (+1)</td>
      <td>4 – 14 saniye</td>
      <td>Tarayıcı diliniz ve zaman diliminiz temiz bir oturumda olsun</td>
    </tr>
    <tr>
      <td>OpenAI / ChatGPT API</td>
      <td>İngiltere (+44), Hollanda (+31), Fransa (+33)</td>
      <td>3 – 10 saniye</td>
      <td>Kurumsal e-posta veya Gmail ile birlikte kullanın</td>
    </tr>
    <tr>
      <td>Google Gemini / Google Cloud</td>
      <td>Hollanda (+31), İngiltere (+44), Polonya (+48)</td>
      <td>5 – 15 saniye</td>
      <td>Hesap açıldıktan sonra Authenticator 2FA tanımlayın</td>
    </tr>
  </tbody>
</table>

<h2>Yazılım Ekipleri İçin API ile Otomatik Doğrulama Mimarisi</h2>
<p>QA otomasyon süreçlerinde veya çoklu test hesabı doğrulamalarında manuel kopyala-yapıştır yapmak yerine <a href='/api-docs'>REST API dokümantasyonumuzdaki</a> uç noktaları doğrudan CI/CD veya Playwright/Selenium test senaryolarınıza entegre edebilirsiniz. Webhook desteği sayesinde gelen OTP kodu saniyesi saniyesine test sunucunuza JSON formatında iletilir.</p>`,
      faqJson: [
        {
          q: "Claude AI telefon doğrulamasında hangi ülke numarası en sorunsuz çalışır?",
          a: "İngiltere (+44) ve Almanya (+49) fiziksel operatör hatları Claude AI doğrulama sisteminde en yüksek anlık onay oranına sahiptir.",
        },
        {
          q: "Ücretsiz açık SMS sitelerindeki numaralar neden ChatGPT ve Claude'da çalışmıyor?",
          a: "Açık sitelerdeki numaralar yüzlerce kişi tarafından aynı gün denendiği ve VoIP olarak işaretlendiği için güvenlik filtreleri tarafından otomatik reddedilir.",
        },
        {
          q: "Doğrulama tamamlandıktan sonra yapay zeka hesabımda tekrar SMS istenir mi?",
          a: "Standart oturum açmalarda e-posta veya Google SSO kullanılır, tekrar SMS istenmez. Ek güvenlik için hesap ayarlarından Authenticator uygulaması tanımlamanız önerilir.",
        },
      ],
    },
    {
      slug: "tek-kullanimlik-sanal-numara-mi-numara-kiralama-mi",
      title: "Tek Kullanımlık SMS Onay mı, Süreli Sanal Numara Kiralama mı? Hangisini Seçmelisiniz?",
      focusKeyword: "sanal numara kiralama",
      metaTitle: `Tek Kullanımlık vs Sanal Numara Kiralama Farkı | ${brandName}`.slice(0, 60),
      metaDescription:
        "Tek kullanımlık SMS onay numarası ile haftalık/aylık sanal numara kiralama arasındaki teknik farklar, maliyet analizi ve doğru kullanım senaryoları.",
      excerpt:
        "Hangi durumda tek seferlik aktivasyon yeterli, hangi projelerde özel kiralık hat zorunlu? Yanlış seçim yapıp hesabınızı riske atmamak için karşılaştırma rehberimiz.",
      coverImageUrl: "https://images.unsplash.com/photo-1563986768609-322da13575f3?w=1200&auto=format&fit=crop&q=80",
      isPillarPage: true,
      readingTimeMins: 5,
      blogCategoryId: catGuides.id,
      relatedServiceCode: "google",
      embeddedServicesJson: ["google", "whatsapp"],
      contentHtml: `<p><strong>Kısa Uzman Yanıtı:</strong> Yalnızca kayıt anında tek bir doğrulama kodu (OTP) isteyen platformlarda <strong>tek kullanımlık SMS onay</strong> en ekonomik çözümdür. Ancak farklı cihazlardan giriş yaparken tekrar SMS isteyen kurumsal e-posta, pazaryeri satıcı hesabı veya uzun vadeli WhatsApp Business hatlarında aynı numaraya günler/haftalar boyunca sınırsız SMS alabilmek için <a href='/numara-kiralama'>sanal numara kiralama</a> tercih edilmelidir.</p>

<h2>Tek Kullanımlık Aktivasyon ile Kiralık Numara Arasındaki Temel Fark</h2>
<p>Kullanıcıların en sık yaptığı hata, her girişte SMS doğrulaması soran kritik bir iş hesabını tek seferlik aktivasyon numarasıyla açmaktır. Tek kullanımlık aktivasyonda numara size yaklaşık 15-20 dakikalık işlem penceresi boyunca tahsis edilir; doğrulama tamamlandığında güvenlik gereği oturum kapatılır ve aynı numarayı haftalar sonra tekrar çağırmak teknik olarak mümkün olmaz.</p>
<p>Buna karşılık kiralık numaralarda seçtiğiniz hat kiralama süresi (örneğin 4 saat, 1 gün, 1 hafta veya 1 ay) boyunca yalnızca sizin panelinize rezerve edilir. Bu süre zarfında o numaraya gelen tüm doğrulama mesajlarını sınırsız kez görüntüleyebilirsiniz.</p>

<table>
  <thead>
    <tr>
      <th>Kriter</th>
      <th>Tek Kullanımlık SMS Onay</th>
      <th>Süreli Sanal Numara Kiralama</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Tahsis Süresi</td>
      <td>15 – 20 dakika (Tek işlem penceresi)</td>
      <td> Saatlik, Günlük, Haftalık veya Aylık</td>
    </tr>
    <tr>
      <td>SMS Alma Limiti</td>
      <td>İlgili servis için anlık aktivasyon</td>
      <td>Kiralama süresince sınırsız tekrar SMS</td>
    </tr>
    <tr>
      <td>Birim Maliyet</td>
      <td>Çok düşük (Servis başı mikro ödeme)</td>
      <td>Süreye göre sabit paket ücreti</td>
    </tr>
    <tr>
      <td>İdeal Senaryo</td>
      <td>Sosyal medya, AI araçları, tek seferlik üyelikler</td>
      <td>Kurumsal WhatsApp, Gmail, global pazaryeri hesapları</td>
    </tr>
  </tbody>
</table>

[service:google]

<h2>Hangi Platform İçin Hangisi Seçilmeli?</h2>
<ul>
  <li><strong>Tek Kullanımlık Seçin:</strong> Telegram, Discord, TikTok, Tinder, ChatGPT/Claude ilk kayıt doğrulaması veya Authenticator (2FA) uygulamasına hemen geçirebileceğiniz hesaplar.</li>
  <li><strong>Kiralık Numara Seçin:</strong> Müşterilerle sürekli yazıştığınız ana işletme hattı, sık sık şifre sıfırlama/güvenlik SMS'i tetikleyen hesaplar veya çok aşamalı yazılım QA testleri.</li>
</ul>`,
      faqJson: [
        {
          q: "Tek kullanımlık aldığım bir numarayı sonradan kiralık numaraya çevirebilir miyim?",
          a: "Hayır. Tek kullanımlık havuz ile uzun süreli kiralık SIM havuzu operatör tarafında farklı altyapılarda tutulduğu için işlem tamamlandıktan sonra kiralığa dönüştürülemez; baştan kiralama menüsünden seçim yapılmalıdır.",
        },
        {
          q: "Kiraladığım numaraya kiralama süresi boyunca kaç adet SMS gelebilir?",
          a: "Seçtiğiniz servis veya tam hat kiralaması kapsamında aktif süreniz boyunca gelen doğrulama SMS'lerinde adet sınırı yoktur; tüm mesajlar panelinize anlık düşer.",
        },
        {
          q: "Tüm servisleri ve anlık ülke stoklarını nereden karşılaştırabilirim?",
          a: "Servisler sayfasından veya kullanıcı panelinizden 150'den fazla ülkenin anlık stok ve fiyatlarını canlı olarak filtreleyebilirsiniz.",
        },
      ],
    },
  ];

  for (const post of initialPosts) {
    await prisma.blogPost
      .upsert({
        where: { slug: post.slug },
        create: {
          ...post,
          status: "PUBLISHED",
          schemaType: "Article",
          seoScore: 92,
          publishedAt: new Date(),
          authorId: author.id,
          embeddedServicesJson: post.embeddedServicesJson as unknown as object,
          faqJson: post.faqJson as unknown as object,
        },
        update: {},
      })
      .catch((e) => console.error("[BLOG_SEED_POST]", post.slug, e));
  }
}

export async function getNativeBlogCategories(): Promise<Array<{ id: string; name: string; slug: string; count: number }>> {
  await ensureInitialBlogsSeeded();
  const cats = await prisma.blogCategory.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: { posts: { where: { status: "PUBLISHED" } } },
      },
    },
  });
  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    count: c._count.posts,
  }));
}

export async function getNativeBlogPosts(opts: {
  page?: number;
  limit?: number;
  categorySlug?: string;
  q?: string;
}): Promise<{ posts: PublicBlogItem[]; totalPages: number; totalPosts: number }> {
  await ensureInitialBlogsSeeded();
  const page = Math.max(1, opts.page || 1);
  const limit = Math.min(30, Math.max(1, opts.limit || 7));
  const q = (opts.q || "").trim();

  const where = {
    status: "PUBLISHED" as const,
    ...(opts.categorySlug
      ? {
          blogCategory: { slug: opts.categorySlug },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q } },
            { excerpt: { contains: q } },
            { focusKeyword: { contains: q } },
          ],
        }
      : {}),
  };

  const [totalPosts, rows] = await Promise.all([
    prisma.blogPost.count({ where }),
    prisma.blogPost.findMany({
      where,
      orderBy: [{ isPillarPage: "desc" }, { publishedAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        author: true,
        blogCategory: true,
      },
    }),
  ]);

  const posts: PublicBlogItem[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    contentHtml: r.contentHtml,
    coverImageUrl: r.coverImageUrl,
    metaTitle: r.metaTitle,
    metaDescription: r.metaDescription,
    focusKeyword: r.focusKeyword,
    readingTimeMins: r.readingTimeMins,
    isPillarPage: r.isPillarPage,
    publishedAt: (r.publishedAt || r.createdAt).toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    viewCount: r.viewCount,
    faqJson: Array.isArray(r.faqJson) ? (r.faqJson as Array<{ q: string; a: string }>) : [],
    author: {
      name: r.author?.name || "Dijital Güvenlik Editörü",
      jobTitle: r.author?.jobTitle || null,
      credentials: r.author?.credentials || null,
    },
    categories: r.blogCategory
      ? [{ id: r.blogCategory.id, name: r.blogCategory.name, slug: r.blogCategory.slug }]
      : [],
    relatedServiceCode: r.relatedServiceCode,
  }));

  return {
    posts,
    totalPosts,
    totalPages: Math.max(1, Math.ceil(totalPosts / limit)),
  };
}

export async function getNativeBlogPostBySlug(slug: string, incrementView = true): Promise<PublicBlogItem | null> {
  await ensureInitialBlogsSeeded();
  const r = await prisma.blogPost.findUnique({
    where: { slug },
    include: { author: true, blogCategory: true },
  });
  if (!r || r.status !== "PUBLISHED") return null;

  if (incrementView) {
    prisma.blogPost
      .update({ where: { id: r.id }, data: { viewCount: { increment: 1 } } })
      .catch(() => {});
  }

  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    contentHtml: r.contentHtml,
    coverImageUrl: r.coverImageUrl,
    metaTitle: r.metaTitle,
    metaDescription: r.metaDescription,
    focusKeyword: r.focusKeyword,
    readingTimeMins: r.readingTimeMins,
    isPillarPage: r.isPillarPage,
    publishedAt: (r.publishedAt || r.createdAt).toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    viewCount: r.viewCount,
    faqJson: Array.isArray(r.faqJson) ? (r.faqJson as Array<{ q: string; a: string }>) : [],
    author: {
      name: r.author?.name || "Dijital Güvenlik Editörü",
      jobTitle: r.author?.jobTitle || null,
      credentials: r.author?.credentials || null,
    },
    categories: r.blogCategory
      ? [{ id: r.blogCategory.id, name: r.blogCategory.name, slug: r.blogCategory.slug }]
      : [],
    relatedServiceCode: r.relatedServiceCode,
  };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Makale içerisindeki `[service:whatsapp]` gibi tokenları gerçek veritabanı servisi ile eşleştirip
 * şık, dönüşüm odaklı gömülü SaaS servis kartlarına dönüştürür.
 */
export async function renderBlogHtmlWithServiceCards(rawHtml: string): Promise<string> {
  const matches = [...rawHtml.matchAll(/\[service:([a-zA-Z0-9_-]+)\]/gi)];
  if (matches.length === 0) return rawHtml;

  const codes = [...new Set(matches.map((m) => m[1].toLowerCase()))];
  const [services, brandName] = await Promise.all([
    prisma.service
      .findMany({
        where: { providerCode: { in: codes }, isActive: true },
        select: { providerCode: true, name: true, slug: true },
      })
      .catch(() => []),
    getBrandName(),
  ]);

  const svcMap = new Map(services.map((s) => [s.providerCode.toLowerCase(), s]));

  return rawHtml.replace(/\[service:([a-zA-Z0-9_-]+)\]/gi, (_full, rawCode: string) => {
    const code = rawCode.toLowerCase();
    const svc = svcMap.get(code);
    const displayName = formatServiceDisplayName(svc?.name, svc?.providerCode || code);
    const seoHref = `/${buildServiceSeoSlug(svc?.providerCode || code, svc?.slug)}`;

    return `<div class="not-prose my-8 p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-[#0B1C30] via-[#102542] to-[#1a1c4b] text-white border border-indigo-400/25 shadow-xl">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="space-y-1.5">
          <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            ${escapeHtml(brandName)} Aktif Fiziksel SIM • İade Garantili
          </div>
          <div class="text-lg sm:text-xl font-black tracking-tight text-white">${escapeHtml(displayName)} Sanal Numara &amp; Anlık SMS Onay</div>
          <p class="text-xs text-slate-300 font-medium" style="margin-bottom:0;">150+ ülke operatörü • Ortalama 5 sn kod teslimatı • Kod gelmezse otomatik bakiye iadesi</p>
        </div>
        <div class="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <a href="${escapeHtml(seoHref)}" class="onaytr-cta-btn px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold transition-all" style="color:#ffffff;text-decoration:none;">
            Ülke &amp; Fiyatlar
          </a>
          <a href="/dashboard" class="onaytr-cta-btn px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-black shadow-lg shadow-emerald-500/25 transition-all" style="color:#052e16;text-decoration:none;">
            Hemen Numara Al →
          </a>
        </div>
      </div>
    </div>`;
  });
}
