require('dotenv').config();
const { Client, GatewayIntentBits, Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, REST, Routes } = require('discord.js');
const axios = require('axios');

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });

client.once(Events.ClientReady, async (c) => {
  console.log(`✅ บอทออนไลน์: ${c.user.tag}`);
  
  const commands = [{ name: 'ping', description: 'ทดสอบระบบ' }];
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  
  try {
    await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), { body: commands });
    console.log('✅ ลงทะเบียน Slash Commands สำเร็จ');
  } catch (error) {
    // 🔴 ใส่ try-catch ตรงนี้เพื่อไม่ให้บอทดับ ถ้าลงทะเบียนไม่ผ่าน
    console.error('❌ ลงทะเบียนไม่สำเร็จ (ข้ามไปก่อน):', error.message);
  }
});

// 🔴 ฟังก์ชันสร้างปุ่มตามสถานะ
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

    await interaction.deferReply({ ephemeral: true });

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

        await interaction.message.edit({ embeds: [updatedEmbed], components: [newRow] });
        await interaction.editReply({ content: result.message });
      } else {
        await interaction.editReply({ content: `❌ เกิดข้อผิดพลาด: ${result.message}` });
      }
    } catch (error) {
      console.error(error);
      await interaction.editReply({ content: '❌ ไม่สามารถเชื่อมต่อกับเซิร์ฟเวอร์หลักได้' });
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
