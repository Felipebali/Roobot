let handler = async (m, { conn }) => {

  await conn.sendMessage(m.key.remoteJid, {
    text: '🏓 Pong!'
  })

}

handler.command = ['ping']

export default handler

