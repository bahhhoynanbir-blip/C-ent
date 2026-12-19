# Denezo Client (launcher) v0.1.1

Minecraft **1.21.11 Fabric** için Denezo temalı launcher. Windows'ta çalışır.

## Neler var
- **Oyna ekranı:** Fareyle çevrilen 3B karakter (kendi skin'in), tek kişilik dünya ve sunucu listesi, tek tık oyna, hızlı giriş.
- **Mod kütüphanesi:** Modrinth ve CurseForge'da ara, tek tıkla kur. Gerekli bağımlılıklar kendiliğinden kurulur. Kurulu modları aç/kapat/sil.
- **Sunucular + şifre kaydedici:** Adres, giriş komutu ve şifre kaydet. Şifre Windows hesabına bağlı olarak şifrelenir.
- **Otomatik giriş ve yeniden bağlanma:** DenezoEsp modu ile çalışır (BETA 4.9 ve üstü).
- **Tuş atamaları:** Oyunu açmadan DenezoEsp ve temel oyun tuşlarını değiştir (`options.txt`'ye yazar).
- **Ayarlar:** RAM, Java yolu (boşsa Java otomatik indirilir), Sodium/Lithium/Iris/Mod Menu seçimi, arka plan resmi.
- İlk oyunda Minecraft, Fabric, kütüphaneler, Java ve seçili modlar kendiliğinden indirilir.

## Jar ve kurulum dosyasını derleme (GitHub, bilgisayarına bir şey kurmadan)
1. DenezoEsp'i derleyip `DenezoEsp-BETA-0.4.9.jar` dosyasını al, bu klasördeki `bundled-mods` içine koy.
2. Bu klasörün içindekileri yeni bir GitHub reposuna yükle (`.github` gizli klasörü dahil, `node_modules` ve `dist` hariç).
3. **Actions** sekmesinde "Build launcher" çalışır. Bitince **DenezoClient** dosyasını indir: içinde `Denezo-Client-Setup-0.1.1.exe` (kurulum) ve `Denezo-Client-0.1.1-portable.exe` var.

## Microsoft girişi için Azure Client ID (bir kerelik)
Microsoft girişi için kendi uygulama kaydın gerekir:
1. portal.azure.com > Microsoft Entra ID > Uygulama kayıtları > Yeni kayıt.
2. Hesap türü: **Herhangi bir kuruluş dizinindeki hesaplar ve kişisel Microsoft hesapları**.
3. Kimlik doğrulama sayfasında **Genel istemci akışlarına izin ver = Evet**.
4. **Uygulama (istemci) kimliği**ni launcher'da Ayarlar > Azure Client ID alanına yapıştır.
5. **Önemli:** Mojang, yeni uygulama kimliklerini elle onaylıyor. Onaylanana kadar giriş "Invalid app registration" hatası verebilir. Başvuru formu: aka.ms/mce-reviewappid. Onay günler sürebilir.

Microsoft girişi için hesabında Minecraft Java Edition olmalı. Çevrimdışı giriş de vardır (sadece isim): tek kişilik, LAN ve çevrimdışı (offline-mode) sunucular içindir; şifreli sunucular Microsoft hesabı ister.

## Gizlilik
- Oturum bilgisi ve sunucu şifreleri Windows'un şifreleme servisiyle (DPAPI) şifrelenir ve sadece bu bilgisayarda açılır.
- Şifre oyuna diske yazılmadan, sadece oyun sürecinin ortam değişkeniyle verilir.
- Şifreyi giriş komutuyla sunucuya göndermek sunucu yönetiminin komutu görebileceği anlamına gelir. Başka yerde kullandığın şifreyi kaydetme.

## Geliştirme
`npm install`, `npm test` (ağ olmadan, sahte sunucularla 19 test), `npm start` (arayüzü aç).
Veriler `%APPDATA%\.denezoclient` içinde durur.
