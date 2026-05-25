const { spawn } = require('node:child_process')
const electronPath = require('electron')

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
if (process.argv.includes('--dev')) {
  env.ASKME_DEV_SERVER = '1'
}

const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env,
})

child.on('error', (error) => {
  console.error(error)
})

child.on('exit', (code) => {
  if (code) {
    console.error(`Electron exited with code ${code}`)
  }
  process.exit(code ?? 0)
})
