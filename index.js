import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason
} from '@whiskeysockets/baileys'

import pino from 'pino'
import fs from 'fs'
import path from 'path'
import chalk from 'chalk'
import qrcode from 'qrcode-terminal'

import './config.js'

// =====================
// MAPA DE PLUGINS
// =====================

const plugins = new Map()
const pluginFolder = './plugins'

// =====================
// BUSCAR TODOS LOS PLUGINS
// =====================

function getPlugins(dir) {

  let results = []
  const list = fs.readdirSync(dir)

  for (const file of list) {

    const filePath = path.join(dir, file)
    const stat = fs.statSync(filePath)

    if (stat.isDirectory()) {

      results = results.concat(getPlugins(filePath))

    } else {

      if (file.endsWith('.js')) {
        results.push(filePath)
      }

    }

  }

  return results
}

// =====================
// CARGAR PLUGINS
// =====================

async function loadPlugins() {

  plugins.clear()

  const files = getPlugins(pluginFolder)

  for (const file of files) {

    try {

      const plugin = await import(`${file}?update=${Date.now()}`)

      plugins.set(file, plugin.default || plugin)

      console.log(chalk.green(`✔ Plugin cargado → ${file}`))

    } catch (err) {

      console.log(chalk.red(`❌ Error en plugin ${file}`))
      console.log(err)

    }

  }

  console.log(chalk.cyan(`📦 Total plugins cargados: ${plugins.size}`))

}

// =====================
// INICIAR BOT
// =====================

async function startBot() {

  await loadPlugins()

  const { state, saveCreds } = await useMultiFileAuthState('./session')

  const { version } = await fetchLatestBaileysVersion()

  const conn = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    auth: state,
    browser: [global.botname || 'Roobot', 'Chrome', '1.0']
  })

  conn.ev.on('creds.update', saveCreds)

  // =====================
  // CONEXIÓN
  // =====================

  conn.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {

    if (qr) {

      console.log(chalk.yellow('\n📱 Escanea el QR:\n'))
      qrcode.generate(qr, { small: true })

    }

    if (connection === 'open') {

      console.log(chalk.green(`🤖 ${global.botname || 'Roobot'} conectado`))

    }

    if (connection === 'close') {

      const reason = lastDisconnect?.error?.output?.statusCode

      if (reason !== DisconnectReason.loggedOut) {

        console.log(chalk.yellow('🔄 Reconectando...'))
        startBot()

      } else {

        console.log(chalk.red('❌ Sesión cerrada'))

      }

    }

  })

  // =====================
  // MENSAJES
  // =====================

  conn.ev.on('messages.upsert', async ({ messages }) => {

    const m = messages[0]

    if (!m.message) return
    if (m.key?.remoteJid === 'status@broadcast') return

    const msg =
      m.message.conversation ||
      m.message.extendedTextMessage?.text ||
      ''

    if (!msg) return
    if (!msg.startsWith(global.prefix)) return

    const args = msg.slice(global.prefix.length).trim().split(/ +/)
    const command = args.shift()?.toLowerCase()

    for (const plugin of plugins.values()) {

      if (!plugin) continue
      if (!plugin.command) continue

      const commands = Array.isArray(plugin.command)
        ? plugin.command
        : [plugin.command]

      if (!commands.includes(command)) continue

      try {

        await plugin(m, {
          conn,
          text: args.join(' '),
          command,
          args
        })

      } catch (err) {

        console.log(chalk.red('❌ Error ejecutando plugin'))
        console.log(err)

      }

    }

  })

}

// =====================
// INICIAR
// =====================

startBot()
