'use strict'
const fs = require('node:fs')
const validator = require('gltf-validator')
const path = process.argv[2] ?? require('node:path').resolve(__dirname, '../../public/Poer.glb')
if (process.argv.length > 3 || !path.toLowerCase().endsWith('.glb')) {
  console.error('Usage: npm run poer:validate -- [file.glb]')
  process.exit(2)
}
validator
  .validateBytes(new Uint8Array(fs.readFileSync(path)), {
    uri: require('node:path').basename(path),
    writeTimestamp: false,
  })
  .then((report) => {
    const { numErrors, numWarnings, messages } = report.issues
    console.log({ file: report.uri, numErrors, numWarnings })
    if (numErrors || numWarnings) console.log(messages.filter((m) => m.severity <= 1))
    if (report.issues.numErrors) process.exitCode = 1
  })
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
