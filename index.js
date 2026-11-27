require('dotenv').config();
const { Client, GatewayIntentBits, Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, REST, Routes } = require('discord.js');
const axios = require('axios');
const http = require('http');

// 🌐 สร้าง Web Server หลอกๆ เพื่อให้ Render ตรวจสอบพอร์ตผ่าน
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Discord Bot is Running!\n');
});
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Web server listening on port ${PORT}`);
});

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });

// 🔴 ดักจับ Error ทุกประเภทไม่ให้บอทพัง
process.on('unhandledRejection', error => {
  console.error('Unhandled promise rejection:', error);
});
process.on('uncaughtException', error => {
  console.error('Uncaught Exception:', error);
});

client.once(Events.ClientReady, async (c) => {
  console.log(`✅ บอทออนไลน์: ${c.user.tag}`);
  
  const commands = [{ name: 'ping', description: 'ทดสอบระบบ' }];
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  
  try {
    await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), { body: commands });
    console.log('✅ ลงทะเบียน Slash Commands สำเร็จ');
  } catch (error) {
    console.error('❌ ลงทะเบียนไม่สำเร็จ (ข้ามไปก่อน):', error.message);
  }
});

// 🔴 ระบบ Auto-Restart ถ้าบอทหลุดการเชื่อมต่อ
client.on('error', error => {
  console.error('Discord Client Error:', error);
});
client.on('shardDisconnect', (event, id) => {
  console.warn(`Shard ${id} disconnected. Reconnecting...`);
});
client.on('shardReconnecting', (id) => {
  console.log(`Shard ${id} reconnecting...`);
});

function getButtons(status, orderId) {
  const row = new ActionRowBuilder();
  
  if (status === "รอตรวจสอบสลิป") {
    row.addComponents(
      new ButtonBuilder().setCustomId(`approve_${orderId}`).setLabel('✅ ยืนยันรับเงิน').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`reject_${orderId}`).setLabel('❌ สลิปไม่ผ่าน').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`cancel_${orderId}`).setLabel('🚫 ยกเลิก').setStyle(ButtonStyle.Secondary)
    );
  } else if (status === "ยืนยันเงินแล้ว") {
    row.addComponents(
      new ButtonBuilder().setCustomId(`start_produce_${orderId}`).setLabel('⚙️ เริ่มผลิต').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`ship_${orderId}`).setLabel('📦 จัดส่งแล้ว').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`cancel_${orderId}`).setLabel('🚫 ยกเลิก').setStyle(ButtonStyle.Danger)
    );
  } else if (status === "กำลังผลิต") {
    row.addComponents(
      new ButtonBuilder().setCustomId(`ship_${orderId}`).setLabel('📦 จัดส่งแล้ว').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`cancel_${orderId}`).setLabel('🚫 ยกเลิก').setStyle(ButtonStyle.Danger)
    );
  } else {
    row.addComponents(
      new ButtonBuilder().setCustomId(`done_${orderId}`).setLabel('✅ เสร็จสิ้น').setStyle(ButtonStyle.Secondary).setDisabled(true)
    );
  }
  
  return row;
}

client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === 'ping') await interaction.reply('🏓 Pong!');
  }

  if (interaction.isButton()) {
    const customId = interaction.customId;
    if (customId.startsWith('done_')) return interaction.reply({ content: 'ออเดอร์นี้เสร็จสิ้นแล้ว', ephemeral: true });

    const parts = customId.split('_');
    let action = parts[0];
    let orderId = parts[1];
    if (action === 'start' && parts[1] === 'produce') {
      action = 'start_produce';
      orderId = parts[2];
    }

    try {
      await interaction.deferReply({ ephemeral: true });
    } catch (e) {
      console.log("Discord Interaction Timeout (บอทหลับ):", e.message);
      return; 
    }

    try {
      const response = await axios.post(process.env.APPS_SCRIPT_URL, {
        action: 'discord_button_action',
        orderId: orderId,
        subAction: action,
        discordUser: interaction.user.username
      });

      const result = response.data;

      if (result.status === 'success') {
        const originalEmbed = interaction.message.embeds[0];
        const updatedEmbed = EmbedBuilder.from(originalEmbed)
          .setColor(result.newStatus === 'ยกเลิก' || result.newStatus === 'สลิปไม่ผ่าน' ? 0xdc3545 : 0x198754)
          .addFields({ name: '📌 สถานะล่าสุด', value: `${result.newStatus} (โดย ${interaction.user.username})` });

        const newRow = getButtons(result.newStatus, orderId);

        try {
          await interaction.message.edit({ embeds: [updatedEmbed], components: [newRow] });
        } catch (e) {
          console.log("ไม่สามารถอัปเดตข้อความได้ (อาจจะช้าเกินไป)");
        }
        
        try {
          await interaction.editReply({ content: result.message });
        } catch (e) {
          console.log("ไม่สามารถตอบกลับได้ (Timeout)");
        }

      } else {
        try {
          await interaction.editReply({ content: `❌ เกิดข้อผิดพลาด: ${result.message}` });
        } catch (e) {}
      }
    } catch (error) {
      console.error(error);
      try {
        await interaction.editReply({ content: '❌ ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์หลักได้' });
      } catch (e) {}
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
