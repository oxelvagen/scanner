# Säkerhetsmodell

CodeMemory är en statisk, lokal PWA. GitHub Pages serverar endast programkod och appikoner. Personliga poster och bilder laddas inte upp till GitHub eller någon annan server.

## Bildskydd

- Bilder krypteras med Web Crypto: AES-GCM-256, slumpmässig 96-bitars IV per bild och postens ID som authenticated additional data.
- Nyckeln härleds från den exakt angivna koden med PBKDF2-HMAC-SHA-256, 310 000 iterationer och en slumpmässig 128-bitars salt per post. Nyckeln är inte exporterbar.
- Databasen innehåller kodens SHA-256-fingeravtryck för uppslag, aldrig koden eller nyckeln i klartext. Loggar och ZIP-export innehåller inte heller koden.
- Upplåsta bilder, koden och nyckeln hålls endast i arbetsminnet. Bild-URL:er återkallas vid avmontering. Vid navigering, omladdning, appbyte eller två minuters inaktivitet låses bilderna.
- Varken databaslistan eller historiken innehåller bildförhandsvisningar. Fel kod kan inte dekryptera en bild. Manipulerad krypterad bilddata avvisas genom GCM-autentisering.
- ZIP-säkerhetskopior bevarar bildkrypteringen. CSV innehåller ingen bilddata och ingen klartextkod.

## Viktiga gränser

**En kod är en åtkomstnyckel, inte en garanti för att innehållet är hemligt.** Den som känner till, fotograferar eller kan gissa koden kan öppna bilderna om personen också har tillgång till den lokala databasen eller en säkerhetskopia. Produktstreckkoder är offentliga och förutsägbara. SHA-256-fingeravtryck kan jämföras mot gissade koder offline. PBKDF2 ersätter inte ett starkt, hemligt lösenord.

Detta är inte ett konto med serverbehörigheter, användarisolering eller skydd mot offline-gissningar. Sådan åtkomstkontroll kräver en annan arkitektur än en ren GitHub Pages-app. Använd inte korta eller offentliga koder som skydd för mycket känsliga bilder. För privata minnen kan man använda en egen QR-kod med ett långt slumpmässigt innehåll.

Namn, kategorier, anteckningar och övriga informationsfält är okrypterade för att möjliggöra sökning. Bara bilderna omfattas av kodlåset. Det går inte att hindra en behörig användare från att ta skärmbilder eller spara en upplåst bild.

## Drift och uppdateringar

HTTPS krävs för kamera, Web Crypto och service worker (localhost undantas vid utveckling). Inga externa teckensnitt, analysverktyg, CDN-avkodare, API-nycklar, Supabase-nycklar eller lösenord används. En restriktiv Content Security Policy förhindrar externa skript och objekt. Service workern cachar bara appfiler; användardata finns i IndexedDB och rensas inte av uppdateringar.

`.gitignore` utesluter miljöfiler, privata nyckelfiler, exporter, lokala verktyg och byggmappar. GitHub Actions använder endast GitHubs tillfälliga standardtoken och OIDC med behörigheter begränsade per jobb. Lägg aldrig in personliga säkerhetskopior eller privata bilder i repositoryt.

Vid framtida schemaändringar ska IndexedDB uppgraderas med en explicit migration. Byt inte databasnamn, fingeravtrycksalgoritm eller nyckelhärledning utan en migreringsplan.
