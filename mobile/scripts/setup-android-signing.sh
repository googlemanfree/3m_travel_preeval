#!/usr/bin/env bash
# Crée la clé de signature Android et pose les 4 secrets GitHub, en une seule commande, SUR VOTRE ORDINATEUR.
# Ni la clé ni les mots de passe ne s'affichent : ils vont dans un dossier privé de votre ordinateur et dans les secrets GitHub.
#
# Prérequis : Java (keytool), GitHub CLI (gh) connecté à votre compte (`gh auth login`), openssl, base64.
# Usage     : bash setup-android-signing.sh
set -euo pipefail

REPO="${REPO:-googlemanfree/3m_travel_preeval}"
DOSSIER="${DOSSIER:-$HOME/3m-cles-android}"
FICHIER="$DOSSIER/3m-upload.jks"
ALIAS="upload"

for outil in keytool gh openssl base64; do
  command -v "$outil" >/dev/null 2>&1 || { echo "Il manque l'outil « $outil ». Installez-le puis relancez."; exit 1; }
done
gh auth status >/dev/null 2>&1 || { echo "GitHub CLI n'est pas connecté : lancez d'abord « gh auth login »."; exit 1; }

if [ -e "$FICHIER" ]; then
  echo "La clé existe déjà : $FICHIER"
  echo "Elle n'est PAS écrasée (la perdre bloquerait les mises à jour). Si vous voulez seulement reposer les secrets, voir mobile/PUBLICATION.md."
  exit 1
fi

umask 077
mkdir -p "$DOSSIER"
chmod 700 "$DOSSIER"

# Mot de passe aléatoire de 24 caractères, jamais affiché ni passé en argument de commande.
KS_PASS="$(openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-24)"
[ "${#KS_PASS}" -eq 24 ] || { echo "Échec de la génération du mot de passe."; exit 1; }
export KS_PASS

keytool -genkeypair -keystore "$FICHIER" -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass:env KS_PASS -keypass:env KS_PASS \
  -dname "CN=3M TRAVEL AGENCY, OU=3M TRAVEL AGENCY, O=3M GROUP SARL, L=Yaounde, C=CM" >/dev/null 2>&1

# Contrôle : la clé s'ouvre bien avec ce mot de passe.
keytool -list -keystore "$FICHIER" -storepass:env KS_PASS -alias "$ALIAS" >/dev/null 2>&1 \
  || { echo "La clé créée ne s'ouvre pas : arrêt."; exit 1; }

printf 'Mot de passe de la clé 3m-upload.jks (fichier et clé identiques)\nAlias : %s\n\n%s\n' "$ALIAS" "$KS_PASS" > "$DOSSIER/MOT-DE-PASSE.txt"
chmod 600 "$DOSSIER/MOT-DE-PASSE.txt" "$FICHIER"

if base64 -w0 "$FICHIER" >/dev/null 2>&1; then B64="$(base64 -w0 "$FICHIER")"; else B64="$(base64 -i "$FICHIER" | tr -d '\n')"; fi

printf '%s' "$B64"     | gh secret set ANDROID_KEYSTORE_BASE64   --repo "$REPO"
printf '%s' "$KS_PASS" | gh secret set ANDROID_KEYSTORE_PASSWORD --repo "$REPO"
printf '%s' "$ALIAS"   | gh secret set ANDROID_KEY_ALIAS         --repo "$REPO"
printf '%s' "$KS_PASS" | gh secret set ANDROID_KEY_PASSWORD      --repo "$REPO"
unset KS_PASS B64

cat <<FIN

Terminé. Les 4 secrets Android sont posés sur $REPO.

À FAIRE MAINTENANT (la clé n'existe qu'ici) : copiez le dossier
  $DOSSIER
(le fichier 3m-upload.jks et MOT-DE-PASSE.txt) dans votre gestionnaire de mots de passe ET sur une clé USB.
Ne le mettez jamais dans le dépôt GitHub ni dans un message.

Si la clé est perdue : avec Play App Signing activé, c'est une clé d'envoi remplaçable (demande de réinitialisation
dans Play Console). Sans sauvegarde, vous ne pourrez plus signer vous-même en local ; le workflow, lui, garde la sienne.

Ensuite, écrivez « secrets posés » : le workflow mobile-release peut être lancé.
FIN
