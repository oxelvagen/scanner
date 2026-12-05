# CodeMemory

En komplett, svensk webbapp och installationsbar PWA för ett personligt kodminne. Skanna streckkoder och QR-koder, spara egen information och öppna krypterade bilder med rätt kod. Appen fungerar offline efter första onlinebesöket.

- **Repository:** https://github.com/oxelvagen/scanner
- **Produktionsadress:** https://scanner.ecoform.se
- **Huvudbranch:** main
- **Appnamn:** CodeMemory

Webbversionen är ett separat Git-projekt. Det befintliga Android-projektet ingår inte och ändras inte.

## Installation och utveckling

Node.js 24 LTS och npm krävs. Projektet använder React, TypeScript och Vite. Inga API-nycklar, konton eller backendtjänster behövs för appen.

```sh
npm ci
npm run dev
```

Öppna http://127.0.0.1:4173. Kamera, kryptering och PWA kräver HTTPS i produktion; localhost är ett säkert utvecklingsundantag. Ladda inte ned eller kopiera personliga säkerhetskopior till repositoryt.

```sh
npm run lint
npm run check:types
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Produktionsfiler skapas i `dist/`. Ikonerna är versionshanterade och kan återskapas med `npm run icons`. `node scripts/fixtures.mjs` skapar testbilder med en verklig QR-kod respektive EAN-13. `npm run format` formaterar källkoden.

## Funktioner

- Kamera öppnas automatiskt i fliken Skanna efter tillåtelse. Bakre kamera föredras; ficklampa erbjuds när enheten stöder det. Utan kamera kan man läsa en kod från en bild eller ange den manuellt.
- QR, EAN-13/8, UPC-A/E, Code 128/39/93, ITF, Codabar, Data Matrix, PDF417 och Aztec avkodas lokalt. Ingen avkodning skickas till en server. 1D-koder kan också läsas när de är vridna 90 grader. Inledande nollor bevaras; UPC-A normaliseras till motsvarande EAN-13 med inledande nolla, och manuellt sparad UPC-A kan hittas via motsvarande EAN-13.
- Namn, beskrivning, kategori, bilder och anteckningar. Valfritt antal egna fält: text, nummer, datum, webblänk och kryssruta. Datum och länkar valideras.
- Kända koder öppnar posten direkt. Redigera, radera med bekräftelse, kopiera och dela. Web Share med bildfiler används där webbläsaren stöder det; annars kopieras informationen som text. Upplåsta bilder kan visas större och hämtas.
- Databas med fritextsökning över standardfält och egna fält, kategorifilter och sortering. Historiken sparar tid och inmatningssätt, utan koden i klartext. Listorna visar aldrig bildförhandsvisningar.
- Systemtema, ljust eller mörkt. Ljud och vibration där plattformen tillåter det.
- ZIP-export/import med hela databasen, krypterade bilder, egna fält, historik och inställningar. CSV-export med metadata och kodfingeravtryck.

## Kodlåsta bilder och lokal lagring

Bilder krypteras med AES-GCM-256 och en nyckel som härleds från koden med PBKDF2, 310 000 iterationer och slumpmässig salt. Bara rätt kod öppnar bilderna. Databasen sparar ett SHA-256-fingeravtryck för uppslag, aldrig koden eller nyckeln i klartext. Upplåsta bilder stängs när posten lämnas, appen går till bakgrunden eller efter två minuters inaktivitet. Ej sparade ändringar kastas vid säkerhetslåsning.

**Produktstreckkoder är inte hemliga lösenord.** Den som känner till eller kan gissa koden och har tillgång till enheten eller säkerhetskopian kan öppna bilderna. Detta är inte serverbaserad användarbehörighet. Använd en egen QR-kod med långt, slumpmässigt innehåll för privata minnen. Namn, anteckningar och andra sökbara fält är okrypterade. Läs [SECURITY.md](SECURITY.md) för den fullständiga säkerhetsmodellen.

All användardata finns i IndexedDB i den aktuella webbläsaren och på den aktuella webbplatsadressen. Ingen synkronisering sker mellan enheter. Privat surfning, rensad webbplatsdata eller webbläsarens lagringsrensning kan radera data. Appen begär beständig lagring när en post sparas, men webbläsaren bestämmer om den beviljas. Ta regelbundna ZIP-säkerhetskopior.

Byte från en tillfällig GitHub-adress till den egna domänen är ett originbyte: flytta då data med ZIP-export/import. Detta skiljer sig från vanliga appuppdateringar på samma adress, som bevarar databasen.

## Säkerhetskopiering

ZIP version 1 innehåller `database.json` och `images/<post-id>/<bild-id>.bin`. Bilder förblir krypterade även i säkerhetskopian. Importen validerar version, fälttyper, sökvägar, dubbletter och bildreferenser innan en atomisk IndexedDB-transaktion genomförs. Fel rullar tillbaka importen. Samma kod ersätter posten; övriga poster bevaras. Historiken dedupliceras med sitt ID.

Gränser: bilder högst 20 MB styck; ZIP-import högst 250 MB okomprimerat totalt, 16 MB JSON och 20 000 filer. Export av större databaser kan kräva mer minne än webbläsaren tillåter och ZIP över importgränsen kan inte återställas i appen. ZIP-filen skyddar bildinnehåll, men okrypterad metadata kan fortfarande vara personlig information.

CSV är UTF-8 med BOM, semikolon och korrekt citering. Innehåll som kan tolkas som kalkylbladsformler neutraliseras. CSV innehåller kodfingeravtryck, inte originalkoden eller bilddata. CSV-import stöds inte. Använd ZIP för återställning.

## PWA, offline och uppdateringar

Manifestet har svenska metadata, standalone-läge, egna 192×192- och 512×512-ikoner, en separat maskbar 512×512-ikon och en 180×180 Apple-ikon.

- **Android/dator:** välj Installera app i webbläsarens meny eller adressfält, om webbläsaren erbjuder installation.
- **iPhone:** öppna i Safari, välj Dela och Lägg till på hemskärmen.

Appfiler, avkodare, ikoner och teckensnitt cachas lokalt av service workern. Första onlinebesöket måste slutföras och appen visa att den är redo offline. Nya versioner upptäcks vid besök och genom en kontroll varje timme när appen är öppen. Knappen Uppdatera aktiverar versionen; osparade ändringar kräver bekräftelse innan omladdning. Bara appcache ersätts. Databasnamnet är stabilt och IndexedDB rensas inte. Framtida schemaändringar kräver explicita migrationer.

Ljud, vibration, ficklampa, bakgrundskörning och installationsgränssnitt beror på plattformen. iOS saknar normalt vibrationsstöd för webbappar. Kameratest på en fysisk iPhone/Android behövs för att bedöma fokus och ljus i verkliga miljöer.

## GitHub Actions och GitHub Pages

`.github/workflows/pages.yml` kör vid pull request, push till main och manuell start:

1. `npm ci` med Node 24.
2. Lint, TypeScript-kontroll och tester.
3. Produktionsbygge.
4. Publicering med GitHubs Pages-artifact och OIDC vid push till main.

Inga personliga tokens eller privata nycklar behövs i workflowt. Vite använder `base: '/'`, vilket är korrekt för en egen domän. `public/CNAME` innehåller `scanner.ecoform.se`. Vid publicering genom Actions ställs den egna domänen även in i repositoryts Pages-inställningar; CNAME-filen ensam ersätter inte den inställningen.

## Exakt DNS-inställning

Lägg till följande hos domänleverantören för ecoform.se:

| Typ   | Namn/host | Värde/mål            | TTL                               |
| ----- | --------- | -------------------- | --------------------------------- |
| CNAME | scanner   | oxelvagen.github.io. | 3600 eller leverantörens standard |

Ange ingen sökväg, inget repositorynamn och inget `https://` i värdet. Om leverantören kräver hela namnet: använd `scanner.ecoform.se` som host. Eventuella A/AAAA-poster med exakt samma host behöver ersättas av CNAME-posten. Ändra inte ecoform.se:s övriga poster. Om DNS-proxy erbjuds, använd DNS-only vid GitHubs domän- och certifikatverifiering.

GitHub Pages ska vara inställt på GitHub Actions och den egna domänen `scanner.ecoform.se`. HTTPS-tvång kan aktiveras när DNS pekar rätt och GitHub har utfärdat certifikatet. Kontrollera och aktivera med GitHub CLI inloggad som repositoryadministratör:

```sh
npm run check:domain
```

Skriptet verifierar rätt CNAME och rätt repository innan det försöker aktivera HTTPS. Om certifikatet inte är klart, kör det igen senare. Alternativt: Settings → Pages → Enforce HTTPS. Normal DNS-propagering och certifikatutfärdande kan ta upp till ett dygn. Se [GitHubs dokumentation](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

## Verifiering

Automatiska tester i `src/core.test.ts`, `src/scanner-regression.test.ts` och `src/Scanner.test.tsx` använder verkliga QR-/streckkodsbilder, Web Crypto och IndexedDB med fake-indexeddb. De täcker avkodning, nollprefix, rotation, bildkryptering, fel kod, manipulerad bilddata, postbindning, unika koder, redigering, historik, databasbevarande, ZIP-rundresa, felaktig import, transaktionsrollback, egna fält och CSV-formelinjektion.

Webbläsarverifiering: 1440×1024 och 390×844, skapa post med bild och eget fält, lås/lås upp, fel kod, QR/EAN-bildavläsning, sökning, kategorier, sortering, historik, teman och ZIP-export/import. En PWA-uppdatering installerades med bevarad post och bild. Appen laddades därefter om och bilden öppnades med previewservern avstängd. Se `design-qa.md` och `docs/` för visuella bevis och testgränser.

### Rättning 1.0.1 – kameraskanning

Den tidigare avkodningen missade korta EAN-etiketter vid 30–45 graders lutning även i skarpa bilder. Läsaren använder nu lokalt inkluderad ZXing-C++ WebAssembly och provar mellanliggande vinklar utöver vinkelräta rotationer. WASM-filen ingår i PWA-cachen; CSP tillåter enbart WebAssembly-kompilering via `wasm-unsafe-eval`, utan generell JavaScript-eval.

Kameran begär upp till 1920 × 1080 (enhetens kapacitet avgör), använder kontinuerligt fokus när det stöds och erbjuder kameraval. Avkodningsfel visas och kameran stoppas, i stället för att fel fångas tyst vid varje bildruta. Gamla kamerastarter och avkodningsresultat ignoreras efter appbyte, byte av kamera eller stängd skannervy.

Verifiering: 31 tester, inklusive EAN vid 0–135 graders rotation och verklig avkodning genom kamerakomponenten med simulerad videoinmatning. I produktionsbygget har EAN-bild öppnat befintlig post och QR-bild avkodats efter omladdning med testservern avstängd. Fysisk avläsning på användarens mobil återstår att bekräfta; testdatorn saknar kamera.

### Kameraflöde 1.0.2

Automatisk detektering använder även webbläsarens inbyggda BarcodeDetector där den finns. Formatstödet kontrolleras först. Den medföljande offline-läsaren används när den inbyggda saknas, missar koden eller ger fel. En fungerande inbyggd läsare fortsätter om reservläsaren inte kan starta. Tidsgränser för avkodning och videostart förhindrar att väntande anrop stannar utan förklaring. Valfria fokusinställningar och kamerainventering blockerar inte videostarten.

Skanningssidan visar om den söker, får läsbara bildrutor eller har hittat en kod och öppnar informationen. En avläst kod går automatiskt till känd post eller vyn för en ny post; resultatövergångarna testas genom App, kamerakomponenten och IndexedDB. Om öppnandet misslyckas visas ett fel och återförsök är möjligt. Inga kamerabilder, koder eller diagnostik skickas till någon server.

40 automatiska tester täcker det utökade flödet. Den här uppdateringen innebär ingen bekräftelse på att felet på användarens fysiska enhet är återskapat eller löst; mobilmodell och webbläsare är fortfarande okända.

### Ny skannerkomponent 1.1.0

Kameraskanningen använder nu `@yudiel/react-qr-scanner` 2.6.0 i stället för appens egna kameraloop. Komponenten hanterar videostart, skanning och stängning av strömmen. Dess separata, inbyggda ZXing-instans konfigureras med appens lokala WASM-fil och värms upp före kamerastart. Därmed behövs ingen extern CDN-anslutning och avkodaren är färdig när kameran börjar skanna. Den tidigare egna `camera-reader.ts` är borttagen.

En träff öppnar automatiskt känd post eller vyn för ny post. Skannern monteras ned efter första träffen, vid appbyte och vid fel. Kameraval, ficklampa, svenska fel, manuell kod och bildavläsning finns kvar. Databasschema och krypteringsformat ändras inte.

Verifiering: 32 automatiska tester. Kameratesterna använder den riktiga skannerkomponenten och dess riktiga avkodare med simulerad kamerahårdvara. I webbläsaren har en levande `canvas.captureStream()` med kod som visas efter kamerastart gått igenom EAN → ny post → spara → skanna igen → befintlig post, samt QR efter återstart. Fysisk avläsning på användarens mobil återstår att bekräfta.

Utvecklingstest: kör `npm run dev -- --port 4181` och öppna `http://127.0.0.1:4181/dev/camera-harness.html`. Testkameran ersätter enbart kamerakällan och kör samma App, skanner, avkodare och IndexedDB som appen. Porten separerar testdata från produktionsdata. `dev/` är ingen produktionsingång och ingår inte i Vites vanliga produktionsbygge.

### Kamerastopp och lokal felsökning 1.1.1

Ett reproducerbart fel i `@yudiel/react-qr-scanner` 2.6.0 avslutade skanningsloopen om `video.readyState` var 0 eller 1 under en enda bildruta. Följande läsbara bildrutor analyserades då aldrig. Regressionstestet gav noll anrop till resultatfunktionen före rättningen och en korrekt EAN-träff efter rättningen. Det återskapar ett faktiskt stopp i komponenten; det bevisar inte ensamt att detta var orsaken på användarens mobil eller i äldre CodeMemory-versioner.

En liten versionsbunden patch i `patches/` schemalägger nästa bildruta vid ett tillfälligt videotapp. Ett saknat videoelement eller en borttagen läsare avslutar fortfarande loopen. `patch-package` körs automatiskt av `postinstall`, även vid `npm ci` i GitHub Actions. Uppströmsversionen är låst till 2.6.0; uppdatering kräver att patchen granskas och återhämtningstestet körs.

Under **Felsök skanning → Visa kamerarapport** finns en rapport om appversion, webbläsare, laddad läsare, videostatus, storlek, videotid, bildräknare och kameraspårets status. Rapporten är lokal och kopieras endast på användarens initiativ. Den innehåller inga streckkodsvärden, bilder, kameraidentifierare eller lagrade poster. 35 automatiska tester omfattar återhämtning från båda tillfälliga videostatusarna och rapportens begränsning av data.

### Native avkodning, synligt bildområde och zoom 1.2.0

Mobilrapporten från 1.1.1 visade en aktiv 1080 × 1920-kamera med kontinuerligt fokus, men nästan inga träffar. Det bekräftade kamerainmatningen; videons bildräknare bevisade inte att avkodningsförsök slutfördes. Vid granskning visade sig den färdiga komponenten alltid importera WASM-ponyfillen, även i Chrome med inbyggd BarcodeDetector.

En avgränsad Vite-alias leder nu enbart komponentens `barcode-detector/ponyfill`-import till `src/browser-detector.ts`. Adaptern importerar originalets `/pure`-ingång för att undvika rekursion. Den kontrollerar stödda format och prioriterar webbläsarens inbyggda läsare när den finns. Den medföljande WASM-läsaren används direkt om native saknas/ger fel, och periodiskt om native inte hittar koden. Initiering och native-anrop har tidsgränser. Regressionstestet verifierar att en native-träff som WASM missar faktiskt går hela vägen till resultatfunktionen; samma test gav noll träffar före ändringen.

Båda läsarna får nu samma beskurna bild som användaren ser genom `object-fit: cover`, med bibehållna sensorpixlar. En stående 1080 × 1920-bild i en 342 × 310-förhandsvisning beskärs till 1080 × 979. Ingen kod behöver rymmas i en liten, osynlig beskärning kring skanningsramen; hela den synliga förhandsvisningen analyseras.

Kameror som rapporterar zoomstöd får ett reglage och en 1×/2×-knapp. Rapporten kompletteras med antal avkodningsförsök, slutförda försök, val av native/WASM, felräknare, analyserad bildstorlek och senaste avkodningstid. Dessa räknare innehåller inga kodvärden eller bilder. Förändringen bekräftar inte bildskärpa eller faktisk avläsningskvalitet på användarens fysiska kamera; detta verifieras genom användarens nästa försök och rapport.
