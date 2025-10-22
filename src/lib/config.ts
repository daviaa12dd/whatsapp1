// Gerenciamento de configurações da Evolution API

export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
}

const CONFIG_KEY = 'evolution_config';

export const configManager = {
  // Obter configuração
  getConfig: (): EvolutionConfig | null => {
    const data = localStorage.getItem(CONFIG_KEY);
    return data ? JSON.parse(data) : null;
  },

  // Salvar configuração
  setConfig: (config: EvolutionConfig): void => {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  },

  // Verificar se está configurado
  isConfigured: (): boolean => {
    const config = configManager.getConfig();
    return !!(config?.apiUrl && config?.apiKey && config?.instance);
  },

  // Limpar configuração
  clearConfig: (): void => {
    localStorage.removeItem(CONFIG_KEY);
  },

  // Testar conexão com a Evolution API
  testConnection: async (config: EvolutionConfig): Promise<{ success: boolean; connected: boolean; state: string; message: string }> => {
    try {
      console.log('Testing connection with config:', {
        apiUrl: config.apiUrl,
        instance: config.instance,
        hasApiKey: !!config.apiKey
      });

      // Usar Edge Function proxy para evitar problemas de Mixed Content (HTTPS -> HTTP)
      const { supabase } = await import('@/integrations/supabase/client');
      
      const { data, error } = await supabase.functions.invoke('evolution-proxy', {
        body: {
          apiUrl: config.apiUrl,
          apiKey: config.apiKey,
          instance: config.instance,
          method: 'GET',
          endpoint: undefined, // Usa o padrão /instance/connectionState/{instance}
        },
      });

      console.log('Evolution proxy response:', {
        data,
        error,
      });

      if (error) {
        console.error('Proxy error:', error);
        return {
          success: false,
          connected: false,
          state: 'error',
          message: 'Erro ao conectar com a Evolution API'
        };
      }

      if (!data || !data.success) {
        console.error('Connection test failed:', {
          status: data?.status,
          data: data?.data,
          message: data?.data?.response?.message || data?.data?.error
        });
        
        // Erro 401 = API Key incorreta
        if (data?.status === 401) {
          console.error('❌ API KEY INCORRETA - A chave de autenticação não é válida');
          console.error('💡 DICA: A API Key é uma chave GLOBAL do servidor Evolution, não específica da instância');
          console.error('💡 Verifique a variável AUTHENTICATION_API_KEY no servidor Evolution');
          return {
            success: false,
            connected: false,
            state: 'unauthorized',
            message: '❌ API Key incorreta - Verifique suas credenciais'
          };
        }
        
        return {
          success: false,
          connected: false,
          state: 'error',
          message: 'Erro ao verificar conexão'
        };
      }

      // Verificar o estado da instância do WhatsApp
      const instanceState = data.data?.instance?.state || 'unknown';
      const isConnected = instanceState === 'open';

      console.log('✅ API accessible. WhatsApp state:', instanceState);
      
      if (isConnected) {
        return {
          success: true,
          connected: true,
          state: instanceState,
          message: '✅ Conexão estabelecida! WhatsApp conectado e pronto para enviar mensagens.'
        };
      } else {
        return {
          success: true, // API está acessível
          connected: false, // Mas WhatsApp não está conectado
          state: instanceState,
          message: `⚠️ API configurada corretamente, mas WhatsApp está ${instanceState === 'close' ? 'DESCONECTADO' : instanceState}. Conecte no Evolution API Manager para enviar mensagens.`
        };
      }
    } catch (error) {
      console.error('Connection test error:', error);
      return {
        success: false,
        connected: false,
        state: 'error',
        message: 'Erro ao testar conexão'
      };
    }
  },
};
