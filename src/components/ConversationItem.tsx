import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn, formatTimestamp } from "@/lib/utils";

interface ConversationItemProps {
  conversation: {
    id: string;
    numero: string;
    nome: string;
    ultimaMensagem: string;
    timestamp: string;
    naoLidas: number;
  };
  isActive: boolean;
  onClick: () => void;
}

export function ConversationItem({
  conversation,
  isActive,
  onClick,
}: ConversationItemProps) {
  const initials = conversation.nome
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full p-4 flex items-start gap-3 border-b border-border hover:bg-secondary/50 transition-all duration-200 text-left",
        isActive && "bg-secondary hover:bg-secondary"
      )}
    >
      <Avatar className="h-12 w-12 shrink-0">
        <AvatarFallback className="bg-primary text-primary-foreground font-semibold">
          {initials}
        </AvatarFallback>
      </Avatar>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between mb-1 gap-2">
          <h3
            className={cn(
              "font-semibold truncate",
              conversation.naoLidas > 0 ? "text-foreground" : "text-foreground/90"
            )}
          >
            {conversation.nome}
          </h3>
          <span
            className={cn(
              "text-xs shrink-0",
              conversation.naoLidas > 0
                ? "text-unread font-medium"
                : "text-muted-foreground"
            )}
          >
            {formatTimestamp(conversation.timestamp)}
          </span>
        </div>
        <p
          className={cn(
            "text-sm truncate",
            conversation.naoLidas > 0
              ? "text-foreground font-medium"
              : "text-muted-foreground"
          )}
        >
          {conversation.ultimaMensagem}
        </p>
      </div>

      {conversation.naoLidas > 0 && (
        <div className="shrink-0 flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-unread text-white text-xs font-bold">
          {conversation.naoLidas}
        </div>
      )}
    </button>
  );
}
