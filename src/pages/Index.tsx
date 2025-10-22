import { useState, useEffect } from "react";
import { ConversationList } from "@/components/ConversationList";
import { ChatArea } from "@/components/ChatArea";
import { Header } from "@/components/Header";
import { storage, initialConversations, initialMessages } from "@/lib/utils";
import { evolutionApi, EvolutionChat, EvolutionMessage } from "@/lib/evolutionApi";
import { configManager } from "@/lib/config";
import { toast } from "sonner";

interface Message {
  id: string;
  texto: string;
  tipo: "recebida" | "enviada";
  enviadaPor: "cliente" | "ia" | "atendente";
  timestamp: string;
  conversationId: string;
  mediaType?: "audio" | "image" | "video" | "document";
  mediaUrl?: string;
  mediaBase64?: string; // Base64 da mídia (quando disponível)
  caption?: string;
  messageKey?: any; // Key completa da mensagem para baixar mídia
}

interface Conversation {
  id: string;
  numero: string;
  nome: string;
  ultimaMensagem: string;
  timestamp: string;
  naoLidas: number;
}

const Index = () => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [useRealData, setUseRealData] = useState(false);
  const [connectionState, setConnectionState] = useState<{ connected: boolean; state: string } | null>(null);
  const [contactsMap, setContactsMap] = useState<Record<string, { name?: string; pushName?: string }>>({});

  // Converter chat da Evolution para formato do app
  const convertEvolutionChat = (chat: any): Conversation => {
    const rawNumber = chat.remoteJid.replace('@s.whatsapp.net', '').replace('@g.us', '');
    const formattedNumber = formatPhoneNumber(rawNumber);
    
    // Buscar nome do contato salvo no WhatsApp - TENTAR MÚLTIPLAS VARIAÇÕES
    const jidVariations = [
      chat.remoteJid,
      chat.remoteJid.replace('@s.whatsapp.net', ''),
      chat.remoteJid.replace('@g.us', ''),
      rawNumber,
      `${rawNumber}@s.whatsapp.net`,
    ];
    
    let contact = null;
    for (const jid of jidVariations) {
      if (contactsMap[jid]) {
        contact = contactsMap[jid];
        break;
      }
    }
    
    // SEMPRE usar o nome do CONTATO, nunca "Você"
    // Prioridade CORRIGIDA: 
    // 1. Nome salvo no contato (name)
    // 2. pushName do contato
    // 3. verifiedName do contato
    // 4. notify do contato
    // 5. pushName do chat
    // 6. Número formatado
    const displayName = sanitizeName(contact?.name) || 
                       sanitizeName(contact?.pushName) || 
                       sanitizeName(contact?.verifiedName) ||
                       sanitizeName(contact?.notify) ||
                       sanitizeName(chat.pushName) || 
                       formattedNumber;
    
    console.log('🔍 Convertendo chat:', {
      jid: chat.remoteJid,
      rawNumber,
      contactFound: !!contact,
      contactName: contact?.name,
      contactPushName: contact?.pushName,
      contactVerified: contact?.verifiedName,
      contactNotify: contact?.notify,
      chatPushName: chat.pushName,
      finalName: displayName,
      allContactKeys: contact ? Object.keys(contact) : []
    });
    
    // Extrair texto da última mensagem
    let lastMsg = 'Sem mensagens';
    if (chat.lastMessage?.message) {
      const msg = chat.lastMessage.message;
      lastMsg = msg.conversation || 
                msg.extendedTextMessage?.text ||
                (chat.lastMessage.messageType === 'audioMessage' ? '🎤 Áudio' : 
                 chat.lastMessage.messageType === 'imageMessage' ? '🖼️ Imagem' :
                 chat.lastMessage.messageType === 'videoMessage' ? '🎥 Vídeo' :
                 chat.lastMessage.messageType === 'documentMessage' ? '📄 Documento' :
                 'Mensagem de mídia');
    }
    
    // Usar o timestamp da última mensagem ou do chat
    let timestamp = new Date().toISOString();
    if (chat.lastMessage?.messageTimestamp) {
      timestamp = new Date(chat.lastMessage.messageTimestamp * 1000).toISOString();
    } else if (chat.updatedAt) {
      timestamp = chat.updatedAt;
    } else if (chat.lastMessageTimestamp) {
      timestamp = new Date(chat.lastMessageTimestamp * 1000).toISOString();
    }
    
    return {
      id: chat.remoteJid,
      numero: formattedNumber,
      nome: displayName, // SEMPRE o nome da outra pessoa
      ultimaMensagem: lastMsg,
      timestamp: timestamp,
      naoLidas: chat.unreadCount || 0,
    };
  };

  const formatPhoneNumber = (number: string): string => {
    const cleaned = number.replace(/\D/g, '');
    if (cleaned.length >= 12) {
      return `+${cleaned.slice(0, 2)} ${cleaned.slice(2, 4)} ${cleaned.slice(4, 9)}-${cleaned.slice(9)}`;
    }
    return number;
  };

  const sanitizeName = (name?: string) => {
    if (!name) return undefined;
    const lowered = name.toLowerCase();
    if (['você','voce','you','me','eu'].includes(lowered)) return undefined;
    return name;
  };

  const convertEvolutionMessage = (msg: any, conversationId: string): Message => {
    // Detectar tipo de mídia
    let mediaType: "audio" | "image" | "video" | "document" | undefined;
    let mediaUrl: string | undefined;
    let caption: string | undefined;
    let mediaBase64: string | undefined;
    let text = '';

    console.log('🎵 Processando mensagem completa:', {
      messageType: msg.messageType,
      hasMessage: !!msg.message,
      hasBase64: !!msg.message?.base64,
      messageKeys: msg.message ? Object.keys(msg.message) : []
    });

    if (msg.message) {
      // Áudio - tentar múltiplas estruturas possíveis
      if (msg.message.audioMessage || msg.messageType === 'audioMessage') {
        mediaType = "audio";
        // PRIORIDADE MÁXIMA: base64 direto no objeto da mensagem
        if (msg.message.base64) {
          mediaBase64 = msg.message.base64;
          console.log('✅ Base64 de áudio encontrado direto na mensagem!', {
            length: mediaBase64.length
          });
        } else if (msg.message.audioMessage) {
          mediaUrl = msg.message.audioMessage.url || 
                     msg.message.audioMessage.directPath ||
                     msg.message.audioMessage.mediaUrl;
          console.log('ℹ️ Usando URL do áudio:', mediaUrl?.substring(0, 100));
        }
        text = '🎤 Áudio';
      }
      // Imagem
      else if (msg.message.imageMessage || msg.messageType === 'imageMessage') {
        mediaType = "image";
        // PRIORIDADE MÁXIMA: base64 direto no objeto da mensagem
        if (msg.message.base64) {
          mediaBase64 = msg.message.base64;
          console.log('✅ Base64 de imagem encontrado direto na mensagem!', {
            length: mediaBase64.length
          });
        } else if (msg.message.imageMessage) {
          mediaUrl = msg.message.imageMessage.url || msg.message.imageMessage.directPath;
          console.log('ℹ️ Usando URL da imagem:', mediaUrl?.substring(0, 100));
        }
        caption = msg.message.imageMessage?.caption;
        text = caption || '🖼️ Imagem';
      }
      // Vídeo
      else if (msg.message.videoMessage || msg.messageType === 'videoMessage') {
        mediaType = "video";
        if (msg.message.base64) {
          mediaBase64 = msg.message.base64;
        } else if (msg.message.videoMessage) {
          mediaUrl = msg.message.videoMessage.url || msg.message.videoMessage.directPath;
        }
        caption = msg.message.videoMessage?.caption;
        text = caption || '🎥 Vídeo';
      }
      // Documento
      else if (msg.message.documentMessage || msg.messageType === 'documentMessage') {
        mediaType = "document";
        if (msg.message.base64) {
          mediaBase64 = msg.message.base64;
        } else if (msg.message.documentMessage) {
          mediaUrl = msg.message.documentMessage.url || msg.message.documentMessage.directPath;
        }
        caption = msg.message.documentMessage?.caption;
        text = caption || `📄 ${msg.message.documentMessage?.fileName || 'Documento'}`;
      }
      // Texto
      else {
        text = msg.message.conversation || 
               msg.message.extendedTextMessage?.text || 
               '';
      }
    }
    
    const result: Message = {
      id: msg.key.id,
      conversationId: conversationId,
      texto: text,
      tipo: msg.key.fromMe ? "enviada" : "recebida",
      enviadaPor: msg.key.fromMe ? "atendente" : "cliente",
      timestamp: msg.messageTimestamp ? new Date(msg.messageTimestamp * 1000).toISOString() : new Date().toISOString(),
      mediaType,
      mediaUrl: mediaBase64 ? undefined : mediaUrl, // Se tem base64, não precisa URL
      mediaBase64, // Novo campo para base64
      caption,
      messageKey: mediaType ? msg.key : undefined, // Incluir key se for mídia
    };

    if (mediaType === 'audio') {
      console.log('✅ Mensagem de áudio FINAL:', {
        hasUrl: !!mediaUrl,
        url: mediaUrl,
        urlType: typeof mediaUrl,
        urlIsString: typeof mediaUrl === 'string',
        urlLength: mediaUrl?.length,
        texto: result.texto,
        fullMessage: JSON.stringify(msg, null, 2).substring(0, 1000)
      });
      
      // DEBUG: Tentar acessar a URL diretamente para verificar CORS
      if (mediaUrl) {
        fetch(mediaUrl, { method: 'HEAD' })
          .then(response => {
            console.log('🎵 Teste de acesso à URL do áudio:', {
              status: response.status,
              headers: Array.from(response.headers.entries()),
              ok: response.ok
            });
          })
          .catch(error => {
            console.error('🎵 ERRO ao acessar URL do áudio:', error);
          });
      }
    }

    return result;
  };

  // Verificar estado da conexão
  const checkConnection = async () => {
    try {
      const state = await evolutionApi.checkConnectionState();
      setConnectionState(state);
      return state;
    } catch (error) {
      console.error('Error checking connection:', error);
      setConnectionState({ connected: false, state: 'error' });
      return { connected: false, state: 'error' };
    }
  };

  // Carregar conversas da Evolution API
  const loadRealChats = async () => {
    setIsLoadingChats(true);
    try {
      // Verificar conexão primeiro
      const state = await checkConnection();
      
      console.log('=== INÍCIO DO CARREGAMENTO DE CHATS ===');
      
      // Buscar contatos primeiro para obter nomes salvos
      try {
        const contacts = await evolutionApi.fetchContacts();
        setContactsMap(contacts);
        console.log('✅ Contatos carregados:', Object.keys(contacts).length);
      } catch (contactError) {
        console.error('❌ Erro ao carregar contatos:', contactError);
        // Continua mesmo se falhar ao carregar contatos
      }
      
      // Buscar conversas
      const rawChats = await evolutionApi.fetchChats();
      console.log('📦 Dados brutos da API:', rawChats);
      console.log('📊 Total de chats recebidos:', rawChats?.length || 0);
      
      if (!rawChats || rawChats.length === 0) {
        toast.info("Nenhuma conversa encontrada no WhatsApp", {
          description: "Certifique-se de que sua instância está conectada",
        });
        setConversations([]);
        return;
      }

      // Agrupar por remoteJid para garantir apenas 1 conversa por contato
      const chatsMap = new Map<string, any>();
      
      rawChats.forEach((chat: any) => {
        const jid = chat.remoteJid;
        
        // Debug: mostrar o que está sendo processado
        console.log('📝 Processando chat:', {
          jid,
          isGroup: jid.includes('@g.us'),
          pushName: chat.pushName,
          hasLastMessage: !!chat.lastMessage
        });
        
        // IGNORAR GRUPOS - apenas conversas individuais
        if (jid.includes('@g.us')) {
          console.log('⏭️ Ignorando grupo:', jid);
          return;
        }
        
        // Se já existe esse contato, verificar qual tem mensagem mais recente
        if (chatsMap.has(jid)) {
          const existing = chatsMap.get(jid);
          const existingTime = existing.lastMessage?.messageTimestamp || existing.updatedAt || 0;
          const newTime = chat.lastMessage?.messageTimestamp || chat.updatedAt || 0;
          
          if (newTime > existingTime) {
            console.log('🔄 Atualizando chat mais recente para:', jid);
            chatsMap.set(jid, chat);
          }
        } else {
          console.log('➕ Adicionando novo chat:', jid);
          chatsMap.set(jid, chat);
        }
      });
      
      console.log('📊 Total após remoção de duplicatas:', chatsMap.size);
      
      // Converter Map para Array
      const uniqueChats = Array.from(chatsMap.values());
      console.log('✅ Chats únicos para exibir:', uniqueChats.length);
      
      // Converter para formato da aplicação
      const convertedChats = uniqueChats.map(convertEvolutionChat);
      
      // Ordenar por timestamp da última mensagem (mais recente primeiro)
      convertedChats.sort((a, b) => 
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );
      
      console.log('🎯 Conversas finais prontas:', convertedChats.length);
      console.log('📋 Preview das primeiras 5:', convertedChats.slice(0, 5).map(c => ({
        nome: c.nome,
        ultimaMensagem: c.ultimaMensagem,
        naoLidas: c.naoLidas
      })));
      
      setConversations(convertedChats);
      setUseRealData(true);
      
      // Mostrar aviso se não estiver conectado
      if (state && !state.connected) {
        toast.warning(`${convertedChats.length} conversas individuais carregadas`, {
          description: "⚠️ WhatsApp DESCONECTADO - Apenas conversas em cache. Grupos foram filtrados.",
          duration: 8000,
        });
      } else {
        toast.success(`${convertedChats.length} conversas carregadas!`, {
          description: `✅ ${convertedChats.length} conversas individuais (grupos filtrados)`,
        });
      }
      
      console.log('=== FIM DO CARREGAMENTO DE CHATS ===');
    } catch (error) {
      console.error('❌ ERRO ao carregar conversas:', error);
      toast.error("Erro ao carregar conversas", {
        description: error instanceof Error ? error.message : "Verifique se a Evolution API está configurada e conectada",
      });
      setConversations([]);
    } finally {
      setIsLoadingChats(false);
    }
  };

  // Inicializar dados
  useEffect(() => {
    const config = configManager.getConfig();
    
    if (config && configManager.isConfigured()) {
      // Limpar dados mockados do localStorage
      storage.clear();
      // Carregar dados reais da Evolution API
      loadRealChats();
    } else {
      toast.info("Modo demonstração ativado", {
        description: "Configure a Evolution API nas Configurações para usar seus chats reais do WhatsApp",
        duration: 5000,
      });
      // Carregar dados mock para demonstração
      storage.setConversations(initialConversations);
      storage.getAllMessages().length === 0 && 
        initialMessages.forEach(msg => storage.addMessage(msg));
      setConversations(initialConversations);
      setUseRealData(false);
    }
  }, []);

  // Carregar mensagens reais
  const loadRealMessages = async (chatId: string) => {
    try {
      console.log('Loading real messages for chat:', chatId);
      const msgs = await evolutionApi.fetchMessages(chatId);
      
      // Ensure msgs is always an array
      const messagesArray = Array.isArray(msgs) ? msgs : [];
      console.log('Messages received:', messagesArray.length);
      
      const convertedMsgs = messagesArray.map(msg => convertEvolutionMessage(msg, chatId));
      convertedMsgs.sort((a, b) => 
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      
      setMessages(convertedMsgs);
      
      const updatedConversations = conversations.map(conv => 
        conv.id === chatId ? { ...conv, naoLidas: 0 } : conv
      );
      setConversations(updatedConversations);
    } catch (error) {
      console.error('Error loading messages:', error);
      toast.error("Erro ao carregar mensagens", {
        description: error instanceof Error ? error.message : "Erro desconhecido",
      });
      setMessages([]);
    }
  };

  // Carregar mensagens quando selecionar conversa
  useEffect(() => {
    if (activeConversationId) {
      if (useRealData) {
        loadRealMessages(activeConversationId);
      } else {
        const conversationMessages = storage.getMessages(activeConversationId);
        setMessages(conversationMessages);
        
        const updatedConversations = conversations.map(conv => 
          conv.id === activeConversationId ? { ...conv, naoLidas: 0 } : conv
        );
        setConversations(updatedConversations);
        storage.setConversations(updatedConversations);
      }
    }
  }, [activeConversationId, useRealData]);

  // Sincronização automática - SEMPRE atualizar conversas da Evolution API
  useEffect(() => {
    if (!useRealData) {
      // Modo de exemplo
      const interval = setInterval(() => {
        const updatedConversations = storage.getConversations();
        setConversations(updatedConversations);
        
        if (activeConversationId) {
          const updatedMessages = storage.getMessages(activeConversationId);
          if (updatedMessages.length !== messages.length) {
            setMessages(updatedMessages);
          }
        }
      }, 5000);
      return () => clearInterval(interval);
    }

    // Atualizar conversas da Evolution API a cada 10 segundos
    const interval = setInterval(() => {
      console.log('🔄 Auto-atualizando conversas...');
      loadRealChats();
    }, 10000);

    return () => clearInterval(interval);
  }, [useRealData]);

  const activeConversation = conversations.find(
    (conv) => conv.id === activeConversationId
  );

  const handleSelectConversation = (id: string) => {
    setActiveConversationId(id);
  };

  const handleSendMessage = async (messageText: string): Promise<void> => {
    if (!activeConversationId) return;

    const activeConv = conversations.find(c => c.id === activeConversationId);
    if (!activeConv) return;

    if (useRealData) {
      try {
        const number = activeConversationId.replace('@s.whatsapp.net', '');
        
        // Otimistically add message to UI first
        const tempMessage: Message = {
          id: `temp-${Date.now()}`,
          conversationId: activeConversationId,
          texto: messageText,
          tipo: "enviada",
          enviadaPor: "atendente",
          timestamp: new Date().toISOString(),
        };
        
        setMessages(prev => [...prev, tempMessage]);
        
        // Send via API
        await evolutionApi.sendMessage(number, messageText);
        
        const updatedConversations = conversations.map(conv => {
          if (conv.id === activeConversationId) {
            return {
              ...conv,
              ultimaMensagem: messageText,
              timestamp: new Date().toISOString(),
            };
          }
          return conv;
        });
        
        updatedConversations.sort((a, b) => 
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        
        setConversations(updatedConversations);
        
        toast.success("Mensagem enviada!", {
          duration: 2000,
        });
      } catch (error) {
        console.error('Error sending message:', error);
        
        // Remove the temporary message on error
        setMessages(prev => prev.filter(m => !m.id.startsWith('temp-')));
        
        const errorMessage = error instanceof Error ? error.message : "Erro desconhecido";
        
        if (errorMessage.includes('não está conectado') || errorMessage.includes('Connection Closed')) {
          toast.error("WhatsApp desconectado", {
            description: "Conecte sua instância do WhatsApp nas Configurações para enviar mensagens",
            duration: 5000,
          });
        } else {
          toast.error("Erro ao enviar mensagem", {
            description: errorMessage,
          });
        }
        throw error;
      }
    } else {
      await new Promise(resolve => setTimeout(resolve, 500));

      const newMessage: Message = {
        id: `${activeConversationId}-${Date.now()}`,
        conversationId: activeConversationId,
        texto: messageText,
        tipo: "enviada",
        enviadaPor: "atendente",
        timestamp: new Date().toISOString(),
      };

      storage.addMessage(newMessage);
      setMessages(prev => [...prev, newMessage]);

      const updatedConversations = conversations.map(conv => {
        if (conv.id === activeConversationId) {
          return {
            ...conv,
            ultimaMensagem: messageText,
            timestamp: new Date().toISOString(),
          };
        }
        return conv;
      });

      updatedConversations.sort((a, b) => 
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );

      setConversations(updatedConversations);
      storage.setConversations(updatedConversations);
    }
  };

  const handleSendAudio = async (audioBlob: Blob): Promise<void> => {
    if (!activeConversationId) return;

    const activeConv = conversations.find(c => c.id === activeConversationId);
    if (!activeConv) return;

    if (useRealData) {
      try {
        const number = activeConversationId.replace('@s.whatsapp.net', '');
        
        // Adicionar mensagem otimista na UI
        const tempMessage: Message = {
          id: `temp-audio-${Date.now()}`,
          conversationId: activeConversationId,
          texto: '🎤 Enviando áudio...',
          tipo: "enviada",
          enviadaPor: "atendente",
          timestamp: new Date().toISOString(),
          mediaType: "audio",
        };
        
        setMessages(prev => [...prev, tempMessage]);
        
        // Enviar via API
        await evolutionApi.sendAudio(number, audioBlob);
        
        // Atualizar conversa
        const updatedConversations = conversations.map(conv => {
          if (conv.id === activeConversationId) {
            return {
              ...conv,
              ultimaMensagem: '🎤 Áudio',
              timestamp: new Date().toISOString(),
            };
          }
          return conv;
        });
        
        updatedConversations.sort((a, b) => 
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        
        setConversations(updatedConversations);
        
        // Remover mensagem temporária e recarregar mensagens
        setTimeout(() => {
          loadRealMessages(activeConversationId);
        }, 1000);
        
      } catch (error) {
        console.error('Error sending audio:', error);
        
        // Remover mensagem temporária
        setMessages(prev => prev.filter(m => !m.id.startsWith('temp-audio-')));
        
        const errorMessage = error instanceof Error ? error.message : "Erro desconhecido";
        
        if (errorMessage.includes('não está conectado') || errorMessage.includes('Connection Closed')) {
          toast.error("WhatsApp desconectado", {
            description: "Conecte sua instância do WhatsApp nas Configurações para enviar áudio",
            duration: 5000,
          });
        } else {
          toast.error("Erro ao enviar áudio", {
            description: errorMessage,
          });
        }
        throw error;
      }
    }
  };

  return (
    <div className="flex flex-col h-screen w-full overflow-hidden bg-background">
      <Header />
      
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar SEMPRE visível */}
        <div className="w-[380px] shrink-0 h-full border-r border-border">
          <ConversationList
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={handleSelectConversation}
          />
        </div>

        {/* Área de chat */}
        <div className="flex-1 h-full">
          <ChatArea
            conversation={
              activeConversation
                ? {
                    id: activeConversation.id,
                    nome: activeConversation.nome,
                    numero: activeConversation.numero,
                  }
                : null
            }
            messages={messages}
            onSendMessage={handleSendMessage}
            onSendAudio={handleSendAudio}
            connectionState={useRealData ? connectionState : null}
            onCheckConnection={checkConnection}
          />
        </div>
      </div>
    </div>
  );
};

export default Index;
