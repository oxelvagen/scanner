import { resolveCname } from 'node:dns/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const run = promisify(execFile)
const gh = process.env.GH_BINARY || 'gh'
const host = 'scanner.ecoform.se'
const target = 'oxelvagen.github.io'
try {
  const answers = await resolveCname(host)
  if (!answers.some((answer) => answer.toLowerCase().replace(/\.$/, '') === target))
    throw new Error(`CNAME måste peka på ${target}. Aktuellt svar: ${answers.join(', ')}`)
  console.log(`DNS verifierad: ${host} → ${target}`)
  const { stdout } = await run(gh, ['api', 'repos/oxelvagen/scanner/pages'])
  const pages = JSON.parse(stdout)
  if (pages.cname !== host)
    throw new Error('Domänen är inte konfigurerad på rätt Pages-repository.')
  await run(gh, [
    'api',
    '--method',
    'PUT',
    'repos/oxelvagen/scanner/pages',
    '-F',
    'https_enforced=true',
  ])
  console.log(`HTTPS-tvång aktiverat för https://${host}`)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  console.error(
    'Om DNS är korrekt men GitHub ännu inte har utfärdat certifikatet: kör kommandot igen när certifikatet är klart i Settings → Pages.',
  )
  process.exitCode = 1
}
