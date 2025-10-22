import { supabase } from '@/integrations/supabase/client';
import { configManager } from './config';

export interface EvolutionChat {
  id: string;
  remoteJid: string;
  name?: string;
  pushName?: string;
  unreadCount: number;
  lastMessageTimestamp?: number;
  lastMessage?: {
    message?: {
      conversation?: string;
      extendedTextMessage?: {
        text?: string;
      };
    };
    pushName?: string;
  };
}

export interface EvolutionContact {
  id: string;
  remoteJid?: string;
  pushName?: string;
  name?: string;
  notify?: string;
  verifiedName?: string;
}

export interface EvolutionMessage {
  key: {
    id: string;
    remoteJid: string;
    fromMe: boolean;
  };
  message?: {
    conversation?: string;
    extendedTextMessage?: {
      text?: string;
    };
    audioMessage?: {
      url?: string;
      mimetype?: string;
      seconds?: number;
    };
    imageMessage?: {
      url?: string;
      caption?: string;
      mimetype?: string;
    };
    videoMessage?: {
      url?: string;
      caption?: string;
      mimetype?: string;
    };
    documentMessage?: {
      url?: string;
      caption?: string;
      fileName?: string;
      mimetype?: string;
    };
  };
  messageTimestamp?: number;
  pushName?: string;
}

export const evolutionApi = {
  // Verificar estado da conexão
  checkConnectionState: async (): Promise<{ connected: boolean; state: string }> => {
    const config = configManager.getConfig();
    if (!config) {
      return { connected: false, state: 'not_configured' };
    }

    try {
      const { data, error } = await supabase.functions.invoke('evolution-proxy', {
        body: {
          apiUrl: config.apiUrl,
          apiKey: config.apiKey,
          instance: config.instance,
          method: 'GET',
          endpoint: undefined,
        },
      });

      if (error || !data?.success) {
        return { connected: false, state: 'error' };
      }

      const state = data.data?.instance?.state || 'unknown';
      return { 
        connected: state === 'open', 
        state 
      };
    } catch (error) {
      console.error('Error checking connection state:', error);
      return { connected: false, state: 'error' };
    }
  },

  // Buscar todos os chats
  fetchChats: async (): Promise<EvolutionChat[]> => {
    const config = configManager.getConfig();
    if (!config) {
      throw new Error('Evolution API não configurada');
    }

    console.log('Fetching chats from Evolution API...');

    const { data, error } = await supabase.functions.invoke('evolution-fetch-chats', {
      body: {
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        instance: config.instance,
      },
    });

    if (error) {
      console.error('Error fetching chats:', error);
      throw new Error('Erro ao buscar conversas');
    }

    if (!data?.success) {
      console.error('Failed to fetch chats:', data);
      throw new Error(data?.error || 'Erro ao buscar conversas');
    }

    console.log('Chats fetched successfully:', data.chats);
    return data.chats || [];
  },

  // Buscar mensagens de um chat específico
  fetchMessages: async (chatId: string): Promise<EvolutionMessage[]> => {
    const config = configManager.getConfig();
    if (!config) {
      throw new Error('Evolution API não configurada');
    }

    console.log('Fetching messages for chat:', chatId);

    const { data, error } = await supabase.functions.invoke('evolution-fetch-messages', {
      body: {
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        instance: config.instance,
        chatId: chatId,
      },
    });

    if (error) {
      console.error('Error fetching messages:', error);
      throw new Error('Erro ao buscar mensagens');
    }

    if (!data?.success) {
      console.error('Failed to fetch messages:', data);
      throw new Error(data?.error || 'Erro ao buscar mensagens');
    }

    console.log('Messages fetched successfully:', data.messages);
    return data.messages || [];
  },

  // Enviar mensagem
  sendMessage: async (number: string, text: string): Promise<boolean> => {
    const config = configManager.getConfig();
    if (!config) {
      throw new Error('Evolution API não configurada');
    }

    // Verificar estado da conexão ANTES de enviar
    console.log('Checking connection state before sending...');
    const connectionState = await evolutionApi.checkConnectionState();
    
    if (!connectionState.connected) {
      console.error('WhatsApp not connected. State:', connectionState.state);
      throw new Error('WhatsApp não está conectado. Por favor, reconecte sua instância no Evolution API Manager.');
    }

    console.log('Connection verified. Sending message to:', number);

    const { data, error } = await supabase.functions.invoke('evolution-send-message', {
      body: {
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        instance: config.instance,
        number: number,
        text: text,
      },
    });

    if (error) {
      console.error('Error sending message:', error);
      throw new Error('Erro ao enviar mensagem');
    }

    if (!data?.success) {
      console.error('Failed to send message:', data);
      throw new Error(data?.error || 'Erro ao enviar mensagem');
    }

    console.log('Message sent successfully');
    return true;
  },

  // Enviar áudio
  sendAudio: async (number: string, audioBlob: Blob): Promise<boolean> => {
    const config = configManager.getConfig();
    if (!config) {
      throw new Error('Evolution API não configurada');
    }

    // Verificar estado da conexão ANTES de enviar
    console.log('Checking connection state before sending audio...');
    const connectionState = await evolutionApi.checkConnectionState();
    
    if (!connectionState.connected) {
      console.error('WhatsApp not connected. State:', connectionState.state);
      throw new Error('WhatsApp não está conectado. Por favor, reconecte sua instância no Evolution API Manager.');
    }

    console.log('Connection verified. Sending audio to:', number);

    // Converter blob para base64
    const arrayBuffer = await audioBlob.arrayBuffer();
    const uint8Array = new Uint8Array(arrayBuffer);
    const binaryString = uint8Array.reduce((acc, byte) => acc + String.fromCharCode(byte), '');
    const audioBase64 = btoa(binaryString);

    console.log('Audio converted to base64, size:', audioBase64.length);

    const { data, error } = await supabase.functions.invoke('evolution-send-audio', {
      body: {
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        instance: config.instance,
        number: number,
        audioBase64: audioBase64,
      },
    });

    if (error) {
      console.error('Error sending audio:', error);
      throw new Error('Erro ao enviar áudio');
    }

    if (!data?.success) {
      console.error('Failed to send audio:', data);
      throw new Error(data?.error || 'Erro ao enviar áudio');
    }

    console.log('Audio sent successfully');
    return true;
  },

  // Buscar contatos do WhatsApp
  fetchContacts: async (): Promise<Record<string, EvolutionContact>> => {
    const config = configManager.getConfig();
    if (!config) {
      throw new Error('Evolution API não configurada');
    }

    console.log('Fetching contacts from Evolution API...');

    const { data, error } = await supabase.functions.invoke('evolution-fetch-contacts', {
      body: {
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        instance: config.instance,
      },
    });

    if (error) {
      console.error('Error fetching contacts:', error);
      throw new Error('Erro ao buscar contatos');
    }

    if (!data?.success) {
      console.error('Failed to fetch contacts:', data);
      throw new Error(data?.error || 'Erro ao buscar contatos');
    }

    console.log('Contacts fetched successfully:', data.contacts?.length || 0);
    
    // Criar um mapa de contatos por remoteJid para busca rápida
    const contactsMap: Record<string, EvolutionContact> = {};
    if (data.contacts && Array.isArray(data.contacts)) {
      data.contacts.forEach((contact: any) => {
        // Tentar múltiplas variações de ID
        const jid = contact.remoteJid || contact.jid || contact.id;
        
        if (jid) {
          // Mapear pelo JID completo
          contactsMap[jid] = {
            id: contact.id,
            remoteJid: jid,
            pushName: contact.pushName || contact.notify || contact.name,
            name: contact.name || contact.verifiedName,
            notify: contact.notify,
            verifiedName: contact.verifiedName,
          };
          
          // Também criar mapeamento para versões do JID (com e sem domínio)
          const variations = [
            jid,
            jid.replace('@s.whatsapp.net', ''),
            jid.replace('@g.us', ''),
            `${jid.replace(/[@.].*$/, '')}@s.whatsapp.net`,
          ];
          
          variations.forEach(v => {
            if (v && !contactsMap[v]) {
              contactsMap[v] = contactsMap[jid];
            }
          });
        }
      });
      
      console.log('📞 Contatos mapeados:', Object.keys(contactsMap).length, 'variações');
      console.log('📝 Exemplo de contatos:', Object.entries(contactsMap).slice(0, 3).map(([k, v]) => ({
        key: k,
        name: v.name,
        pushName: v.pushName,
      })));
    }
    
    return contactsMap;
  },

  // Buscar QR Code para conexão
  fetchQRCode: async (): Promise<{ qrcode?: string; pairingCode?: string; connected: boolean }> => {
    const config = configManager.getConfig();
    if (!config) {
      throw new Error('Evolution API não configurada');
    }

    console.log('Fetching QR Code from Evolution API...');

    const { data, error } = await supabase.functions.invoke('evolution-proxy', {
      body: {
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        instance: config.instance,
        method: 'GET',
        endpoint: `/instance/connect/${encodeURIComponent(config.instance)}`,
      },
    });

    if (error) {
      console.error('Error fetching QR code:', error);
      throw new Error('Erro ao buscar QR code');
    }

    if (!data?.success) {
      console.error('Failed to fetch QR code:', data);
      throw new Error(data?.error || 'Erro ao buscar QR code');
    }

    console.log('QR Code response:', data);

    // Verificar se já está conectado
    const state = data.data?.instance?.state;
    if (state === 'open') {
      return {
        connected: true,
      };
    }

    // Retornar QR code ou pairing code
    return {
      qrcode: data.data?.qrcode?.base64 || data.data?.base64,
      pairingCode: data.data?.pairingCode || data.data?.code,
      connected: false,
    };
  },
};
