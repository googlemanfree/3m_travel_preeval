import { useState } from "react";
import { Bell, X, FileText, Mail, CheckCircle2, AlertTriangle, ChevronRight } from "lucide-react";
import { useLocation } from "wouter";
import { getAdminSessionToken } from "@/lib/adminSession";
import { trpc } from "@/lib/trpc";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { prefetchPolicy, type NetworkHint } from "@/lib/lazyWithTimeout";
import { openAdminLink } from "@/lib/adminNavigation";

/** Sondage de la cloche : 20 s sur une bonne connexion, 60 s en 3G, 2G ou économie de données (chaque passage retélécharge la liste). */
function bellPollingMs(): number {
  if (typeof navigator === "undefined") return 20_000;
  return prefetchPolicy((navigator as Navigator & { connection?: NetworkHint }).connection) === "all" ? 20_000 : 60_000;
}

const ICONS: Record<string, any> = {
  new_evaluation: FileText,
  new_contact_message: Mail,
  new_document: FileText,
  payment_received: CheckCircle2,
  simulator_load_failed: AlertTriangle,
};

function timeAgo(date: string | Date): string {
  const diffMs = Date.now() - new Date(date).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return `il y a ${days} j`;
}

export default function AdminNotificationBell({ tone = "light" }: { tone?: "light" | "dark" }) {
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [, navigate] = useLocation();
  const sessionToken = getAdminSessionToken();

  const { data, refetch } = trpc.adminNotifications.list.useQuery(
    { sessionToken, limit: 20, unreadOnly },
    { enabled: !!sessionToken, refetchInterval: bellPollingMs() }
  );

  const markAsRead = trpc.adminNotifications.markAsRead.useMutation({
    onSuccess: () => refetch(),
  });
  const markAllAsRead = trpc.adminNotifications.markAllAsRead.useMutation({
    onSuccess: () => refetch(),
  });

  if (!sessionToken) return null;

  const notifications = data?.notifications ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unreadCount > 0 ? `${unreadCount} notification(s) non lue(s)` : "Notifications"}
          className={`relative w-10 h-10 flex items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${tone === "dark" ? "hover:bg-white/10" : "hover:bg-gray-100"}`}
        >
          <Bell className={`w-5 h-5 ${tone === "dark" ? "text-white" : "text-gray-600"}`} aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-red-500 text-white text-[10px] font-bold rounded-full">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      {/* Largeur bornée à l'écran : sur un petit téléphone, la liste ne sort plus à gauche. */}
      <PopoverContent align="end" collisionPadding={8} className="w-[min(22rem,calc(100vw-1rem))] p-0">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-gray-100">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-sm text-gray-900">Notifications</h3>
            <button
              type="button"
              aria-pressed={unreadOnly}
              onClick={() => setUnreadOnly((value) => !value)}
              className={`min-h-8 rounded-full border px-2.5 text-[11px] font-semibold ${unreadOnly ? "border-blue-600 bg-blue-600 text-white" : "border-gray-200 text-gray-600 hover:bg-gray-50"}`}
            >
              Non lues{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </button>
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => markAllAsRead.mutate({ sessionToken })}
              disabled={markAllAsRead.isPending}
              className="min-h-9 px-1 text-xs text-blue-700 hover:underline disabled:opacity-50"
            >
              Tout marquer comme lu
            </button>
          )}
        </div>
        <div className="max-h-[min(24rem,60dvh)] overflow-y-auto overscroll-contain">
          {notifications.length === 0 ? (
            <p className="text-sm text-gray-500 text-center py-8">{unreadOnly ? "Tout est lu." : "Aucune notification pour le moment."}</p>
          ) : (
            notifications.map((n) => {
              const Icon = ICONS[n.type] || Bell;
              return (
                <div
                  key={n.id}
                  className={`flex gap-3 px-4 py-3 border-b border-gray-50 last:border-0 ${!n.isRead ? "bg-blue-50/50" : ""}`}
                >
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
                    <Icon className="w-4 h-4 text-blue-600" />
                  </div>
                  {/* Toute la ligne mène à la fiche 360° ou à la section qui traite l'alerte, et la marque comme lue. */}
                  <button
                    type="button"
                    data-testid="admin-notification-open"
                    onClick={() => {
                      if (!n.isRead) markAsRead.mutate({ sessionToken, notificationId: n.id });
                      setOpen(false);
                      if (n.link?.href) openAdminLink(n.link.href, navigate);
                    }}
                    className="flex-1 min-w-0 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                  >
                    <p className="text-sm font-medium text-gray-900">{n.title}</p>
                    <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{n.message}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-gray-400">
                      <span>{timeAgo(n.createdAt)}</span>
                      {n.link?.label ? (
                        <span className="inline-flex items-center font-semibold text-blue-700">
                          {n.link.label}
                          <ChevronRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      ) : null}
                    </p>
                  </button>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => markAsRead.mutate({ sessionToken, notificationId: n.id })}
                      disabled={markAsRead.isPending}
                      aria-label="Marquer comme lu"
                      className="-m-2 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
