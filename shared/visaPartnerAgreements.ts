/**
 * Textes signables des partenaires « assistance visa » : protocole d'accord (cadre) et contrat de partenariat (prestation, prix, facturation).
 * Proposition de rédaction : 3M la relit et peut la modifier avant l'envoi (écran Conventions de partenariat), et un juriste doit la valider.
 * Émission, signature, contresignature et PDF : circuit existant (server/routers/partnerConvention.ts).
 *
 * Mise en forme attendue par le PDF : un bloc = un paragraphe séparé par une ligne vide ; un titre « Article N — … » est seul sur sa ligne.
 */
import type { ConventionTextInput } from "./partnerConvention";
import { formatXaf } from "./openingFee";
import { VISA_SERVICES, VISA_SERVICE_LABELS, formatPercent, servicePrice, type VisaRateGrid, type VisaRateOverrides } from "./visaPartners";

export type VisaAgreementKind = "visa_contract" | "visa_protocol";
export const isVisaAgreementKind = (kind: string): kind is VisaAgreementKind => kind === "visa_contract" || kind === "visa_protocol";

const oneLine = (value: string | null | undefined, fallback = "") => (String(value ?? "").replace(/\s+/g, " ").trim() || fallback);
const lowerFirst = (value: string) => (value ? value.charAt(0).toLowerCase() + value.slice(1) : value);

export const VISA_PROTOCOL_FINANCIAL_TERMS = "Le présent protocole n'emporte par lui-même aucun paiement. Les prix, la facturation et les délais de règlement sont fixés par le contrat de partenariat que les Parties signent pour confier des dossiers à 3M.";

/** Clause de prix du contrat, écrite à partir de la grille VALIDÉE (et des tarifs particuliers du partenaire). */
export function visaContractFinancialTerms(grid: VisaRateGrid, overrides: VisaRateOverrides = {}): string {
  const vat = grid.vatBps ? `Ces prix s'entendent hors taxes ; la TVA au taux de ${formatPercent(grid.vatBps)} s'y ajoute.` : "Aucune TVA n'est ajoutée à ces prix ; si 3M y devenait assujettie, la taxe s'y ajouterait au taux légal après information écrite du Partenaire.";
  return [
    ...VISA_SERVICES.map((service) => `${VISA_SERVICE_LABELS[service]} : ${formatXaf(servicePrice(grid, overrides, service))} par dossier.`),
    grid.urgentBps > 0 ? `Dossier demandé en urgence et accepté comme tel par 3M : majoration de ${formatPercent(grid.urgentBps)}.` : "",
    ...grid.tiers.map((tier) => `Remise de volume : ${formatPercent(tier.discountBps)} à partir de ${tier.minDossiers} dossiers sur une même facture.`),
    vat,
    `Règlement : ${grid.paymentTermsDays === 0 ? "à réception de la facture" : `${grid.paymentTermsDays} jours à compter de la date de la facture`}.`,
  ].filter(Boolean).join("\n");
}

function parties(input: ConventionTextInput): string[] {
  const { provider, party } = input;
  const identity = [
    oneLine(party.name),
    `immatriculée sous le numéro ${oneLine(party.legalRegistration, "[à préciser : registre du commerce]")}`,
    party.taxId ? `identifiant fiscal ${oneLine(party.taxId)}` : "",
    `dont l'établissement est situé à ${oneLine(party.city, "[à préciser : ville]")}, ${oneLine(party.country, "[à préciser : pays]")}`,
    `représentée par ${oneLine(party.representativeName, "[à préciser : représentant]")}${party.representativeRole ? `, ${oneLine(party.representativeRole)}` : ""}`,
  ].filter(Boolean).join(", ");
  return [
    "Entre les soussignés",
    `${provider.legalName}, ${lowerFirst(provider.legalForm)}, immatriculée sous le numéro ${provider.registration}, ${provider.registryAuthority}, identifiant fiscal ${provider.taxpayerId}, dont le siège est situé à ${provider.addressLine}, exploitant l'enseigne commerciale ${provider.commercialName}, représentée par ${provider.representativeName}, ${provider.representativeTitle}, ci-après « 3M ».`,
    `Et : ${identity}, dûment habilité(e) à l'engager, ci-après « le Partenaire ».`,
    "3M et le Partenaire sont ci-après désignés ensemble « les Parties ».",
  ];
}

const dateFr = (date: Date) => date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Douala" });

function protocolBlocks(input: ConventionTextInput): string[] {
  const { terms } = input;
  return [
    ...parties(input),
    "Préambule",
    "Le Partenaire a la confiance de ses clients et connaît leur projet de voyage. 3M maîtrise la préparation des dossiers de visa : liste des pièces, cohérence des justificatifs, formulaires, lettres et suivi des démarches. En réunissant ces deux métiers, les Parties veulent offrir aux voyageurs un service plus complet, plus clair et plus honnête, sans que le Partenaire ait à créer sa propre équipe visa et sans que son client change d'interlocuteur.",
    `Le présent protocole fixe l'esprit et les règles de cette collaboration. Référence : ${input.reference}. Protocole émis le ${dateFr(input.issuedAt)}.`,
    "Il a été convenu ce qui suit.",

    "Article 1 — Objet",
    "Le présent protocole d'accord définit le cadre dans lequel le Partenaire peut confier à 3M le traitement de dossiers d'assistance visa de ses propres clients. Il est complété par un contrat de partenariat, qui en fixe les prix et les modalités pratiques. En cas de contradiction, le contrat prévaut.",

    "Article 2 — Ce que chaque Partie apporte",
    "3M apporte une équipe dédiée à la préparation des dossiers, une méthode de contrôle des pièces, un espace privé en ligne où le Partenaire dépose ses dossiers et suit leur avancement, et une réponse écrite à chaque étape.\nLe Partenaire apporte la relation avec ses clients, des informations exactes sur leur situation et leur projet, et des pièces lisibles et authentiques.",

    "Article 3 — Le principe de respect de la clientèle",
    "Le client confié reste le client du Partenaire. 3M ne le contacte pas directement, sauf accord donné par le Partenaire pour le dossier concerné, et ne lui propose aucun service concurrent de ceux du Partenaire à l'occasion de ce dossier. Une personne qui s'adresse d'elle-même à 3M, sans lien avec un dossier confié, n'est pas concernée par cette règle.",

    "Article 4 — Une information loyale des voyageurs",
    "La décision d'accorder ou de refuser un visa appartient aux seules autorités compétentes. Aucune des Parties ne promet un visa, un délai de décision, un emploi ou une admission. Les Parties refusent tout dossier reposant sur une pièce fausse, modifiée ou trompeuse, et s'interdisent d'offrir ou de recevoir un avantage pour influencer une décision.",

    "Article 5 — Dispositions financières",
    terms.financialTerms.trim(),

    "Article 6 — Pilotage de la collaboration",
    "Chaque Partie désigne un interlocuteur. Les interlocuteurs font le point au moins une fois par trimestre sur les dossiers confiés, la qualité des pièces, les refus éventuels et les améliorations utiles. Ils recherchent ensemble une solution à toute difficulté avant qu'elle ne devienne un différend.",

    "Article 7 — Confidentialité et données personnelles",
    "Les informations échangées, notamment les tarifs, les méthodes et l'identité des clients, sont confidentielles pendant la durée du protocole et trois (3) ans après son terme. Les données personnelles des voyageurs sont traitées conformément à la loi camerounaise n° 2024/017 du 23 décembre 2024 relative à la protection des données à caractère personnel et aux autres textes applicables. Elles ne servent qu'au traitement du dossier confié.",

    "Article 8 — Image et communication",
    "Chaque Partie reste propriétaire de son nom, de son logo et de ses supports. Leur utilisation par l'autre Partie, y compris la mention « partenaire de 3M TRAVEL AGENCY », demande un accord écrit préalable, qui peut être retiré.",

    "Article 9 — Indépendance et absence d'exclusivité",
    "Les Parties restent indépendantes. Le protocole ne crée ni société, ni mandat, ni lien de subordination. Il n'est exclusif pour aucune d'elles.",

    "Article 10 — Durée et fin du protocole",
    `Le protocole prend effet à la contresignature de 3M pour une durée de ${terms.termMonths} mois. Il se renouvelle par accord écrit. Chaque Partie peut y mettre fin par écrit, sans avoir à se justifier, moyennant un préavis de ${terms.noticeDays} jours. Les dossiers en cours sont menés à leur terme selon le contrat de partenariat. Les articles 3 et 7 survivent à la fin du protocole, l'article 3 pendant douze (12) mois.`,

    "Article 11 — Droit applicable et différends",
    "Le protocole est régi par le droit camerounais et, pour les matières qu'ils couvrent, par les Actes uniformes de l'OHADA. Les Parties recherchent d'abord une solution amiable. À défaut d'accord dans un délai de trente (30) jours, les juridictions compétentes de Yaoundé (Cameroun) connaissent du litige, sous réserve des règles impératives contraires.",

    "Article 12 — Signature électronique",
    "Les Parties reconnaissent la valeur de la signature électronique apposée par le lien personnel envoyé par 3M : elle est horodatée, rattachée à l'empreinte numérique (SHA-256) du texte signé et vaut signature manuscrite entre elles. Toute modification fait l'objet d'un avenant écrit.",
    annex(input),
  ].flat();
}

function contractBlocks(input: ConventionTextInput): string[] {
  const { terms } = input;
  return [
    ...parties(input),
    "Préambule",
    "Le Partenaire propose à ses clients des services de voyage ou d'accompagnement et souhaite leur offrir une assistance visa fiable sans mobiliser sa propre équipe. 3M dispose de cette équipe et de ses méthodes. Le présent contrat permet au Partenaire de confier ses dossiers en quelques minutes, d'en suivre le traitement à tout moment et de connaître à l'avance le prix de chaque prestation, tout en gardant la relation avec son client.",
    `Référence : ${input.reference}. Contrat émis le ${dateFr(input.issuedAt)}.`,
    "Il a été convenu ce qui suit.",

    "Article 1 — Objet",
    "Le présent contrat fixe les conditions dans lesquelles le Partenaire confie à 3M, dossier par dossier, une prestation d'assistance visa au bénéfice de ses propres clients (« les Voyageurs »), et dans lesquelles 3M réalise et facture cette prestation au Partenaire.",

    "Article 2 — Prestations de 3M",
    "Selon le service demandé, la prestation comprend : l'examen du projet et des pièces remises ; la liste des pièces à fournir ou à corriger ; la préparation ou la vérification des formulaires ; la rédaction ou la relecture des lettres utiles au dossier ; le contrôle final de cohérence ; les conseils pour le rendez-vous ; la remise du dossier préparé au Partenaire.\nSauf accord écrit, la prestation ne comprend pas les droits de visa, les frais de centre de dépôt, les traductions, les assurances, les billets, les réservations, les frais d'envoi, ni la représentation du Voyageur devant une autorité.",

    "Article 3 — Dépôt et prise en charge d'un dossier",
    "3.1 Dépôt. Le Partenaire dépose chaque dossier dans l'espace privé en ligne que 3M met à sa disposition, avec les pièces en sa possession et l'indication de la date de voyage souhaitée.\n3.2 Réponse. 3M répond dans un délai indicatif de deux (2) jours ouvrés : prise en charge, demande de complément ou refus motivé.\n3.3 Prise en charge. Le contrat s'applique au dossier dès que 3M le déclare « En traitement ». Le prix est figé à cette date.\n3.4 Compléments. Le délai de traitement est suspendu tant que les pièces ou informations demandées n'ont pas été reçues.\n3.5 Refus. 3M peut refuser un dossier incomplet, tardif, incohérent ou présentant un risque de fraude. Un dossier refusé avant sa prise en charge n'est pas facturé.",

    "Article 4 — Engagements de 3M",
    "3M s'engage à traiter chaque dossier avec soin, selon les exigences officielles connues à la date du traitement ; à informer le Partenaire de chaque étape dans son espace privé ; à lui signaler sans délai toute pièce manquante, douteuse ou proche de son expiration ; à corriger sans supplément une erreur qui lui est imputable dans un document qu'elle a préparé. 3M est tenue d'une obligation de moyens.",

    "Article 5 — Engagements du Partenaire",
    "Le Partenaire s'engage à informer le Voyageur de l'intervention de 3M et à recueillir son accord avant de transmettre ses données ; à remettre des pièces authentiques et des informations exactes ; à répondre rapidement aux demandes de complément ; à ne promettre ni visa ni délai ; à fixer librement son propre prix envers le Voyageur, en lui indiquant clairement ce qui relève de ses honoraires et ce qui relève des frais officiels ; à régler les factures de 3M aux échéances prévues, que le Voyageur l'ait payé ou non.",

    "Article 6 — Respect de la clientèle du Partenaire",
    "Le Voyageur reste le client du Partenaire. 3M ne le contacte directement que si le Partenaire l'a autorisé pour le dossier concerné. Pendant la durée du contrat et douze (12) mois après son terme, 3M ne démarche pas les Voyageurs confiés pour leur vendre un service proposé par le Partenaire. Une personne qui s'adresse d'elle-même à 3M n'est pas concernée par cette interdiction.",

    "Article 7 — Prix",
    terms.financialTerms.trim(),
    "Les frais officiels et les frais de tiers avancés par 3M à la demande écrite du Partenaire sont refacturés à l'identique, sur justificatif. 3M peut réviser ses prix en informant le Partenaire par écrit au moins trente (30) jours à l'avance ; les dossiers déjà pris en charge conservent leur prix.",

    "Article 8 — Facturation et paiement",
    "8.1 Facture. 3M établit une facture qui détaille les dossiers pris en charge sur la période, les remises et les taxes éventuelles. Elle est envoyée par e-mail et reste disponible dans l'espace privé du Partenaire.\n8.2 Paiement. La facture est réglée en francs CFA (XAF), par l'un des moyens indiqués par 3M, avec le numéro de la facture en référence.\n8.3 Contestation. Toute contestation motivée est adressée par écrit dans les dix (10) jours suivant la réception ; la partie non contestée reste due à l'échéance.\n8.4 Retard. En cas de retard, et après un rappel écrit resté sans effet pendant huit (8) jours, 3M peut suspendre la prise en charge de nouveaux dossiers et la remise des dossiers non réglés.",

    "Article 9 — Annulation d'un dossier",
    "Le Partenaire peut annuler un dossier par écrit. Avant la prise en charge, rien n'est dû. Après la prise en charge, le prix reste dû en proportion du travail déjà réalisé, que 3M justifie ; il est dû en totalité lorsque le dossier préparé a été remis.",

    "Article 10 — Décision des autorités et responsabilité",
    "La décision d'accorder ou de refuser un visa, ainsi que son délai, relèvent des seules autorités compétentes. Un refus, un retard ou une demande de pièce supplémentaire de leur part n'ouvre pas droit au remboursement de la prestation, sauf faute prouvée de 3M.\nChaque Partie répond des dommages directs causés par son manquement. Sauf faute lourde ou intentionnelle, la responsabilité de 3M pour un dossier est limitée au prix payé par le Partenaire pour ce dossier. Le Partenaire répond des conséquences d'une pièce fausse ou d'une information inexacte qu'il a transmise en connaissance de cause.",

    "Article 11 — Lutte contre la fraude",
    "Les Parties respectent les lois relatives à la fraude documentaire, à la corruption, au blanchiment et à la traite des personnes. Aucune ne propose ou n'accepte un avantage pour influencer une décision. En cas de soupçon sérieux, 3M suspend le dossier et en informe le Partenaire. Une fraude avérée autorise la résiliation immédiate du contrat ; les prestations réalisées restent dues.",

    "Article 12 — Protection des données personnelles",
    "12.1 Rôles. Pour les données des Voyageurs, le Partenaire est responsable du traitement et 3M agit pour son compte, selon ses instructions, au sens de la loi camerounaise n° 2024/017 du 23 décembre 2024. Les autres textes applicables au Voyageur, dont le règlement général européen sur la protection des données lorsqu'il s'applique, sont également respectés.\n12.2 Sécurité. 3M limite l'accès aux pièces aux personnes chargées du dossier, les conserve dans un espace protégé et ne les utilise pour aucune autre finalité.\n12.3 Incident. Toute violation de données est signalée à l'autre Partie sans délai, au plus tard sous soixante-douze (72) heures, avec les informations utiles aux déclarations exigées par la loi.\n12.4 Fin de traitement. À la demande du Partenaire, 3M restitue ou supprime les pièces d'un dossier clôturé, sauf celles que la loi lui impose de conserver.",

    "Article 13 — Confidentialité",
    "Les informations non publiques échangées, notamment les tarifs, les méthodes et l'identité des clients, restent confidentielles pendant la durée du contrat et trois (3) ans après son terme, sauf obligation légale de les communiquer.",

    "Article 14 — Marque et communication",
    "Aucune Partie n'utilise le nom, le logo ou les supports de l'autre sans son accord écrit. Le Partenaire peut informer le Voyageur que son dossier est préparé avec le concours de 3M TRAVEL AGENCY.",

    "Article 15 — Indépendance, absence d'exclusivité et cession",
    "Les Parties restent indépendantes. Le contrat ne crée ni société, ni mandat, ni contrat de travail. Il n'est exclusif pour aucune d'elles et n'impose aucun volume minimal. Il ne peut être cédé sans l'accord écrit de l'autre Partie.",

    "Article 16 — Durée et résiliation",
    `16.1 Durée. Le contrat prend effet à la contresignature de 3M pour une durée de ${terms.termMonths} mois. Il se renouvelle par accord écrit.\n16.2 Résiliation sans motif. Chaque Partie peut y mettre fin par écrit moyennant un préavis de ${terms.noticeDays} jours.\n16.3 Manquement. Si une Partie manque à une obligation essentielle et n'y remédie pas dans les quinze (15) jours suivant une mise en demeure écrite, l'autre peut résilier le contrat.\n16.4 Dossiers en cours. Les dossiers déjà pris en charge sont menés à leur terme, sauf fraude ou défaut de paiement, et les sommes nées avant la fin du contrat restent dues. Les articles 6, 8, 10, 12 et 13 survivent à son terme.`,

    "Article 17 — Force majeure",
    "Aucune Partie n'est responsable d'un retard ou d'une inexécution causés par un cas de force majeure, notamment la fermeture d'un consulat, une décision des autorités ou une interruption générale des réseaux. Elle en informe l'autre sans délai. Si l'empêchement dure plus de soixante (60) jours, chacune peut résilier le contrat sans indemnité.",

    "Article 18 — Droit applicable et différends",
    "Le contrat est régi par le droit camerounais et, pour les matières qu'ils couvrent, par les Actes uniformes de l'OHADA. Les Parties recherchent d'abord une solution amiable par écrit. À défaut d'accord dans un délai de trente (30) jours, les juridictions compétentes de Yaoundé (Cameroun) connaissent du litige, sous réserve des règles impératives contraires.",

    "Article 19 — Signature électronique et dispositions générales",
    "Les Parties reconnaissent la valeur de la signature électronique apposée par le lien personnel envoyé par 3M : elle est horodatée, rattachée à l'empreinte numérique (SHA-256) du texte signé et vaut signature manuscrite entre elles. Toute modification fait l'objet d'un avenant écrit. Si une clause est nulle, les autres demeurent. Le contrat est rédigé en langue française, qui seule fait foi.",
    annex(input),
  ].flat();
}

function annex(input: ConventionTextInput): string[] {
  const { party, provider, terms } = input;
  const rows = [
    `Référence : ${input.reference}`,
    `Partenaire : ${oneLine(party.name)}`,
    `Représentant : ${oneLine(party.representativeName, "[à préciser : représentant]")}${party.representativeRole ? `, ${oneLine(party.representativeRole)}` : ""}`,
    `Contact du Partenaire : ${oneLine(party.email)}`,
    `Durée : ${terms.termMonths} mois à compter de la contresignature de 3M`,
    `Préavis de résiliation : ${terms.noticeDays} jours`,
    `Contact 3M : ${provider.email}`,
  ];
  return ["Annexe 1 — Conditions particulières", rows.join("\n")];
}

export function buildVisaAgreementText(input: ConventionTextInput): string {
  return (input.kind === "visa_protocol" ? protocolBlocks(input) : contractBlocks(input)).join("\n\n");
}
