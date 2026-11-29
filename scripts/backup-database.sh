#!/usr/bin/env bash
# Sauvegarde complète d'une base MySQL, en LECTURE SEULE (aucune écriture, aucune suppression).
#
#   DATABASE_URL='mysql://utilisateur:motdepasse@hôte:port/base' bash scripts/backup-database.sh [dossier-de-sortie]
#
# Produit, dans le dossier de sortie (par défaut ./sauvegardes) :
#   - base-AAAAMMJJ-HHMMSS.sql.gz   : le dump complet (structure + données)
#   - base-AAAAMMJJ-HHMMSS.sha256   : l'empreinte du fichier (pour vérifier qu'il n'est pas altéré)
#   - base-AAAAMMJJ-HHMMSS.comptes.txt : nombre de lignes par table AU MOMENT de la sauvegarde (à comparer après chargement ailleurs)
# Le mot de passe n'est jamais affiché ni écrit dans un fichier. Prérequis : le client MySQL (mysqldump, mysql).
set -euo pipefail

: "${DATABASE_URL:?Définissez DATABASE_URL (mysql://utilisateur:motdepasse@hôte:port/base)}"
command -v mysqldump >/dev/null || { echo "mysqldump est introuvable : installez le client MySQL." >&2; exit 1; }

OUT="${1:-./sauvegardes}"
mkdir -p "$OUT"
STAMP="$(date +%Y%m%d-%H%M%S)"

# Décompose l'adresse sans jamais l'afficher.
eval "$(python3 - <<'PY'
import os, shlex
from urllib.parse import urlparse, unquote
u = urlparse(os.environ["DATABASE_URL"])
for key, value in {"DB_HOST": u.hostname or "", "DB_PORT": str(u.port or 3306), "DB_USER": unquote(u.username or ""), "DB_PASS": unquote(u.password or ""), "DB_NAME": (u.path or "/").lstrip("/")}.items():
    print(f"{key}={shlex.quote(value)}")
PY
)"

# Mot de passe fourni par un fichier temporaire protégé (jamais en argument de commande, visible dans la liste des processus).
CNF="$(mktemp)"; chmod 600 "$CNF"; trap 'rm -f "$CNF"' EXIT
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$DB_USER" "$DB_PASS" "$DB_HOST" "$DB_PORT" > "$CNF"

DUMP="$OUT/base-$STAMP.sql.gz"
mysqldump --defaults-extra-file="$CNF" --single-transaction --quick --no-tablespaces --routines --triggers --default-character-set=utf8mb4 "$DB_NAME" | gzip > "$DUMP"
sha256sum "$DUMP" > "$OUT/base-$STAMP.sha256"

# Comptes par table (lecture seule).
{
  echo "# Lignes par table — $(date -u +%FT%TZ)"
  mysql --defaults-extra-file="$CNF" -N -B "$DB_NAME" -e "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() ORDER BY table_name" | while read -r table; do
    count="$(mysql --defaults-extra-file="$CNF" -N -B "$DB_NAME" -e "SELECT COUNT(*) FROM \`$table\`")"
    printf '%s\t%s\n' "$table" "$count"
  done
} > "$OUT/base-$STAMP.comptes.txt"

echo "Sauvegarde terminée : $DUMP ($(du -h "$DUMP" | cut -f1)), $(($(wc -l < "$OUT/base-$STAMP.comptes.txt") - 1)) table(s)."
echo "Conservez ces fichiers hors de Manus ET hors de Railway."
