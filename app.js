import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./supabase-config.js";

/* ---------- Données fixes ---------- */
const PH = [
  { n:1, t:"Formation tactique", h:"Évaluation pratique, décision du formateur", crit:[["tir","Stand de tir"],["cqb","CQB"],["faces","Faces et formations"],["secu","Sécurité des armes"]] },
  { n:2, t:"Questionnaire", h:"15/20 minimum", note:true, min:15 },
  { n:3, t:"Protection rapprochée", h:"La VIP doit arriver saine et sauve", crit:[["place","Placement autour de la VIP"],["esc","Escorte et déplacement"],["reac","Réaction à l'attaque"],["coord","Coordination d'équipe"]], chk:"VIP arrivée saine et sauve" },
  { n:4, t:"Aptitude terrain", h:"Apte / non apte, décision du formateur", crit:[["stress","Gestion du stress"],["deci","Prise de décision"],["comm","Communication (SITREP)"],["disc","Discipline"]], yes:"Apte", no:"Non apte" },
  { n:5, t:"Test final", h:"15/20 minimum et avis favorable du jury", crit:[["tac","Tactique"],["comm","Communication"],["ethi","Respect de l'éthique"],["comp","Comportement"]], min:15, chk:"Avis favorable du jury" }
];
const POSTES = [["gerant","Gérant","Gérant de l'académie"],["cogerant","Co-gérant","Co-gérants"],["formateur","Formateur","Formateurs"],["encadrant","Encadrant","Encadrants"]];
const posteLabel = k => (POSTES.find(p => p[0] === k) || ["", k])[1];
const FILTRES = [["tous","Tous"],["cours","En cours"],["ok","Titularisés"],["bad","Éliminés / exclus"]];
const PRIV = ["programme","formulaires","candidats","noire","historique"];
const DEF_COND = ["Avoir un compte Roblox de plus de 100 jours", "Être sérieux, respectueux et disponible pour les sessions", "Connaître les bases du RP Fondation SCP", "Accepter le règlement de l'académie"];

/* ---------- Outils ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const ts = t => t ? Date.parse(t) : 0;
const fmt = t => t ? new Date(t).toLocaleString("fr-BE", { day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit" }) : "";
const fDate = s => s ? new Date(s).toLocaleString("fr-BE", { weekday:"long", day:"numeric", month:"long", hour:"2-digit", minute:"2-digit" }) : "";
const banner = t => { $("banner").hidden = !t; $("bannerTxt").textContent = t || ""; };
const initial = s => (String(s || "?").trim()[0] || "?").toUpperCase();
const okAvatar = u => typeof u === "string" && /^https:\/\/cdn\.discordapp\.com\/[A-Za-z0-9_./-]+$/.test(u);
// Photo Discord si on l'a, sinon l'initiale du nom
const avatarHTML = (url, nom, cls = "av") => okAvatar(url)
  ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" data-ini="${esc(initial(nom))}">`
  : `<span class="${cls}">${esc(initial(nom))}</span>`;

// Si une photo Discord ne charge pas, on remet l'initiale
document.addEventListener("error", e => { const im = e.target;
  if (im.tagName === "IMG" && im.dataset.ini != null) { const sp = document.createElement("span"); sp.className = im.className; sp.textContent = im.dataset.ini; im.replaceWith(sp); }
}, true);

/* ---------- Supabase ---------- */
const configured = !String(SUPABASE_URL).includes("COLLE_ICI");
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true } }) : null;
if (!sb) banner("Le site n'est pas encore relié à Supabase : remplis le fichier supabase-config.js (voir GUIDE.md).");

/* ---------- État ---------- */
let me = null, myId = "", prof = null;           // prof = { nom, poste, admin }
let C = [], N = {}, J = [], M = [], E = [], A = [], R = null, K = [];   // K = notes internes
let Fm = [], Rp = [], fmLoaded = false, curForm = null, fSel = null, fEdit = null, fFilt = "attente";
let sel = null, filt = "tous", drafts = {}, lastSig = "";
const isF = () => !!prof;
const isSA = () => !!prof?.admin;                                   // admin du site
const isA = () => isSA() || (!!prof && (prof.poste === "gerant" || prof.poste === "cogerant"));
const canTouch = m => isSA() || (isA() && !m.admin && (m.poste !== "gerant" || prof.poste === "gerant"));
const canGiveGerant = () => isSA() || prof?.poste === "gerant";

/* ---------- Navigation ---------- */
function route() {
  let r = location.hash.slice(1) || "accueil";
  if (r.startsWith("form-")) { curForm = r.slice(5); show("form"); renderPublicForm(); return; }
  if (!["accueil","recrutement","academie","connexion","attente",...PRIV].includes(r)) r = "accueil";
  if (PRIV.includes(r) && !isF()) r = me ? "attente" : "connexion";
  if (r === "connexion" && me) r = isF() ? "candidats" : "attente";
  if (r === "attente" && !me) r = "connexion";
  show(r);
}
function show(r) {
  document.querySelectorAll(".view").forEach(v => v.classList.toggle("on", v.id === "v-" + r));
  document.querySelectorAll("nav a").forEach(a => { if (a.dataset.r === r) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current"); });
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);

/* ---------- Connexion Discord ---------- */
$("okPriv").onchange = () => { $("discordBtn").disabled = !$("okPriv").checked; };
$("discordBtn").onclick = async () => {
  if (!sb) { $("authMsg").textContent = "Le site n'est pas encore configuré."; return; }
  const { error } = await sb.auth.signInWithOAuth({ provider: "discord", options: { redirectTo: location.origin + location.pathname } });
  if (error) $("authMsg").textContent = "Connexion impossible : " + error.message;
};
const logout = async () => { await sb?.auth.signOut(); location.hash = "accueil"; };
$("logout2").onclick = logout;
$("copyId").onclick = async () => { try { await navigator.clipboard.writeText(myId); $("copyId").textContent = "Copié"; } catch { $("copyId").textContent = "Sélectionne-le"; } };

function discordIdOf(u) {
  const i = (u?.identities || []).find(x => x.provider === "discord");
  return i?.identity_data?.provider_id || i?.id || u?.user_metadata?.provider_id || "";
}
async function setUser(u) {
  me = u || null; myId = me ? discordIdOf(me) : ""; prof = null;
  if (me) {
    const { data: poste } = await sb.rpc("my_poste");
    if (poste) {
      const { data } = await sb.from("membres").select("nom,poste,admin").eq("discord_id", myId).maybeSingle();
      prof = data || { nom: me.user_metadata?.full_name || "Membre", poste, admin: false };
      // Met à jour sa photo Discord dans l'équipe (si elle a changé)
      const url = me.user_metadata?.avatar_url || me.user_metadata?.picture || "";
      if (okAvatar(url)) sb.rpc("sync_avatar", { p_url: url }).then(() => loaders.equipe());
    }
  }
  $("myId").textContent = myId || "introuvable";
  renderWho(); renderRecru(); renderAnn();
  if (isF()) await loadPrivate(); else { C = []; N = {}; J = []; M = []; K = []; Rp = []; sel = null; fSel = null; fEdit = null; if (sb) loaders.formulaires(); }
  renderTeam(); renderCand(); route();
}
function renderWho() {
  document.body.classList.toggle("auth", isF());
  $("rAdmin").hidden = !isA(); $("annForm").hidden = !isA(); $("teamAdmin").hidden = !isA(); $("fNew").hidden = !isA();
  if (!me) { $("who").innerHTML = `<a class="btn sm light" href="#connexion">Espace équipe</a>`; return; }
  const name = prof?.nom || me.user_metadata?.full_name || me.user_metadata?.name || "Connecté";
  const myAv = me.user_metadata?.avatar_url || "";
  $("who").innerHTML = `${avatarHTML(myAv, name, "who-av")}<span>${esc(name)}${prof ? " · " + esc(posteLabel(prof.poste)) + (prof.admin ? " · Admin du site" : "") : ""}</span><button class="btn sm light" type="button" id="logout">Déconnexion</button>`;
  $("logout").onclick = logout;
}

/* ---------- Chargement des données ---------- */
const loaders = {
  candidats: async () => { const { data, error } = await sb.from("candidats").select("*"); if (!error) { C = data; if (sel && !C.some(c => c.id === sel)) sel = null; } renderCand(); },
  notes:     async () => { const { data, error } = await sb.from("notes").select("*"); if (!error) { N = {}; data.forEach(n => N[n.id] = n); } renderCand(); },
  journal:   async () => { const { data, error } = await sb.from("journal").select("*").order("at", { ascending:false }).limit(300); if (!error) J = data; renderLog(); },
  membres:   async () => { if (isF()) { const { data, error } = await sb.from("membres").select("*"); if (!error) M = data; } await loaders.equipe(); },
  equipe:    async () => { const { data, error } = await sb.from("equipe_publique").select("*"); if (!error) E = data; else $("team").innerHTML = `<div class="empty">Impossible de charger l'équipe.</div>`; renderTeam(); },
  site:      async () => { const { data } = await sb.from("site").select("*").eq("id", "recrutement").maybeSingle(); R = data?.data || {}; renderRecru(); },
  formulaires: async () => { const { data, error } = await sb.from("formulaires").select("*").order("at", { ascending:false }); if (!error) { Fm = data; fmLoaded = true; } renderPubForms(); renderForms(); if (curForm && location.hash.startsWith("#form-")) renderPublicForm(); },
  reponses:  async () => { if (!isF()) return; const { data, error } = await sb.from("reponses").select("*").order("at", { ascending:false }); if (!error) Rp = data; renderForms(); },
  commentaires: async () => { const { data, error } = await sb.from("commentaires").select("*").order("at", { ascending:true }); if (!error) K = data; renderComs(); },
  annonces:  async () => { const { data, error } = await sb.from("annonces").select("*").order("at", { ascending:false }).limit(20); if (!error) A = data; renderAnn(); }
};
async function loadPrivate() { await Promise.all([loaders.candidats(), loaders.notes(), loaders.journal(), loaders.membres(), loaders.commentaires(), loaders.formulaires(), loaders.reponses()]); }
const pending = {};
function refetch(t) { if (!loaders[t]) return; clearTimeout(pending[t]); pending[t] = setTimeout(() => loaders[t](), 150); }

async function log(texte, c) {
  try { await sb.from("journal").insert({ texte, cand: c?.id || null, cand_nom: c?.nom || null, par: myId, par_nom: prof?.nom || "" }); } catch {}
}

/* ---------- Recrutement ---------- */
function recState() {
  const r = R || {}, now = Date.now(), d = r.debut ? Date.parse(r.debut) : null, f = r.fin ? Date.parse(r.fin) : null;
  if (!r.ouvert) return { k:"closed", t:"Recrutements fermés" };
  if (d && now < d) return { k:"soon", t:"Ouverture prochaine" };
  if (f && now > f) return { k:"closed", t:"Recrutements terminés" };
  return { k:"open", t:"Recrutements ouverts" };
}
function recCard(big) {
  if (R == null) return `<span class="rstate">Chargement…</span>`;
  const r = R, st = recState(), link = r.lien && /^https:\/\//.test(r.lien) ? r.lien : "";
  const dates = (r.debut || r.fin || r.places) ? `<p class="rdates">${r.debut ? `<span><i>Début</i>${esc(fDate(r.debut))}</span>` : ""}${r.fin ? `<span><i>Fin</i>${esc(fDate(r.fin))}</span>` : ""}${r.places ? `<span><i>Places</i>${esc(r.places)}</span>` : ""}</p>` : "";
  let left = "";
  if (st.k === "open" && r.fin) { const h = Math.max(0, Math.round((Date.parse(r.fin) - Date.now()) / 36e5)); left = `<span class="count">${h >= 48 ? "Encore " + Math.round(h / 24) + " jours" : "Encore " + h + " h"}</span>`; }
  const msg = r.message ? `<p>${esc(r.message)}</p>` : `<p>${st.k === "open" ? "Les candidatures sont ouvertes. Remplis le formulaire pour tenter ta chance." : st.k === "soon" ? "Les candidatures ouvriront bientôt. Reste attentif aux annonces." : "Aucun recrutement en cours. Les prochaines dates seront annoncées ici et sur le Discord."}</p>`;
  const btn = st.k === "open" && link ? `<div class="row"><a class="btn red" href="${esc(link)}"${link.startsWith(location.origin) ? "" : ' target="_blank" rel="noopener"'}>Postuler maintenant</a></div>` : (!big ? `<div class="row"><a class="btn light" href="#recrutement">En savoir plus</a></div>` : "");
  return `<span class="rstate"><i></i>${st.t}</span>${left}${msg}${dates}${btn}`;
}
function renderRecru() {
  const k = R == null ? "" : recState().k;
  $("rHero").className = "rcard " + k; $("rHero").innerHTML = recCard(false);
  $("rPage").className = "rcard big " + k; $("rPage").innerHTML = recCard(true);
  const cond = R?.conditions ? R.conditions.split("\n").map(s => s.trim()).filter(Boolean) : DEF_COND;
  $("rCond").innerHTML = `<ul>${cond.map(c => `<li>${esc(c)}</li>`).join("")}</ul>`;
  if (isA() && R && !document.activeElement?.closest("#rForm")) {
    $("rOuvert").checked = !!R.ouvert; $("rDebut").value = R.debut || ""; $("rFin").value = R.fin || "";
    $("rLien").value = R.lien || ""; $("rPlaces").value = R.places || ""; $("rMsg").value = R.message || "";
    $("rCondIn").value = R.conditions ?? DEF_COND.join("\n");
  }
}
setInterval(renderRecru, 60000);
$("rForm").onsubmit = async e => { e.preventDefault(); if (!isA()) return;
  const lien = $("rLien").value.trim();
  if (lien && !/^https:\/\//.test(lien)) { $("rSaved").textContent = "Le lien doit commencer par https://"; return; }
  const was = !!R?.ouvert;
  const d = { ouvert: $("rOuvert").checked, debut: $("rDebut").value, fin: $("rFin").value, lien, places: $("rPlaces").value, message: $("rMsg").value.trim(), conditions: $("rCondIn").value.trim(), majPar: prof.nom };
  const { error } = await sb.from("site").upsert({ id: "recrutement", data: d, updated_at: new Date().toISOString() });
  if (error) { $("rSaved").textContent = "Échec de l'enregistrement."; return; }
  $("rSaved").textContent = "Enregistré."; R = d; renderRecru();
  log(was !== d.ouvert ? (d.ouvert ? "a ouvert les recrutements" : "a fermé les recrutements") : "a modifié les infos de recrutement");
};

/* ---------- Annonces ---------- */
function renderAnn() {
  if (!sb) { $("annonces").innerHTML = `<div class="empty">Aucune annonce.</div>`; return; }
  $("annonces").innerHTML = A.length ? A.map(a => `<article class="ann"><h3>${esc(a.titre)}</h3><time>${esc(fmt(a.at))}${a.par_nom ? " · " + esc(a.par_nom) : ""}</time><p>${esc(a.texte)}</p>${isA() ? `<div class="row"><button class="btn ghost sm" type="button" data-ann="${esc(a.id)}">Supprimer</button></div>` : ""}</article>`).join("") : `<div class="empty">Aucune annonce pour le moment.</div>`;
}
$("annForm").onsubmit = async e => { e.preventDefault(); if (!isA()) return;
  const titre = $("aTitre").value.trim(), texte = $("aTxt").value.trim(); if (!titre || !texte) return;
  const { error } = await sb.from("annonces").insert({ titre, texte, par_nom: prof.nom });
  if (error) { banner("Publication impossible."); return; }
  $("aTitre").value = ""; $("aTxt").value = ""; loaders.annonces(); log(`a publié l'annonce « ${titre} »`);
};
$("annonces").onclick = e => { const b = e.target.closest("[data-ann]"); if (!b || !isA()) return;
  ask("Supprimer cette annonce ?", "Elle ne sera plus visible sur le site.", async () => { await sb.from("annonces").delete().eq("id", b.dataset.ann); loaders.annonces(); }, "", "Supprimer"); };

/* ---------- Équipe ---------- */
function renderTeam() {
  if (!sb) { $("team").innerHTML = `<div class="empty">L'équipe s'affichera une fois Supabase configuré.</div>`; return; }
  $("team").innerHTML = POSTES.map(([k, , plural]) => {
    const L = E.filter(m => m.poste === k).sort((a, b) => ts(a.created_at) - ts(b.created_at));
    const top = k === "gerant" || k === "cogerant";
    const cards = L.length ? L.map(m => `<div class="member ${top ? "top" : ""}">${avatarHTML(m.avatar, m.nom)}<div><b>${esc(m.nom)}</b>${m.roblox ? `<span>Roblox : ${esc(m.roblox)}</span>` : ""}</div></div>`).join("") : `<div class="empty">Aucun membre pour l'instant.</div>`;
    return `<div class="tgroup"><h3>${esc(plural)} <small>${L.length}</small></h3><div class="tgrid ${top ? "lead2" : ""}">${cards}</div></div>`;
  }).join("");
  if (!isA()) return;
  const order = p => POSTES.findIndex(x => x[0] === p);
  const L = [...M].sort((a, b) => order(a.poste) - order(b.poste) || a.nom.localeCompare(b.nom));
  $("mTable").innerHTML = `<thead><tr><th>Nom</th><th>ID Discord</th><th>Poste</th><th>Roblox</th><th>Admin du site</th><th></th></tr></thead><tbody>${L.map(m => `<tr>
    <td><span class="mrow">${avatarHTML(m.avatar, m.nom, "av sm")}<b>${esc(m.nom)}</b>${m.discord_id === myId ? " <small>(toi)</small>" : ""}</span></td><td><code>${esc(m.discord_id)}</code></td>
    <td>${canTouch(m) && m.discord_id !== myId ? `<select data-poste="${esc(m.discord_id)}" aria-label="Poste de ${esc(m.nom)}">${POSTES.filter(p => p[0] !== "gerant" || canGiveGerant()).map(([k, l]) => `<option value="${k}" ${m.poste === k ? "selected" : ""}>${l}</option>`).join("")}</select>` : esc(posteLabel(m.poste))}</td>
    <td>${esc(m.roblox)}</td>
    <td>${isSA() && m.discord_id !== myId ? `<label class="chk"><input type="checkbox" data-adm="${esc(m.discord_id)}" ${m.admin ? "checked" : ""}> Admin</label>` : (m.admin ? "Oui" : "")}</td>
    <td>${canTouch(m) && m.discord_id !== myId ? `<button class="btn ghost sm" type="button" data-rm="${esc(m.discord_id)}">Retirer</button>` : ""}</td></tr>`).join("")}</tbody>`;
  [...$("tPoste").options].forEach(o => o.disabled = o.value === "gerant" && !canGiveGerant());
}
$("teamForm").onsubmit = async e => { e.preventDefault(); if (!isA()) return;
  const m = { discord_id: $("tId").value.trim(), nom: $("tNom").value.trim(), poste: $("tPoste").value, roblox: $("tRbx").value.trim() };
  if (!/^[0-9]{15,21}$/.test(m.discord_id)) { $("teamMsg").textContent = "L'ID Discord doit contenir uniquement des chiffres (15 à 21)."; return; }
  const { error } = await sb.from("membres").insert(m);
  if (error) { $("teamMsg").textContent = error.code === "23505" ? "Cet ID Discord est déjà dans l'équipe." : "Ajout impossible (droits insuffisants ?)."; return; }
  $("teamMsg").textContent = ""; ["tId","tNom","tRbx"].forEach(i => $(i).value = "");
  loaders.membres(); log(`a ajouté ${m.nom} à l'équipe (${posteLabel(m.poste)})`);
};
$("mTable").addEventListener("change", async e => {
  const a = e.target.closest("[data-adm]");
  if (a && isSA()) { const m = M.find(x => x.discord_id === a.dataset.adm);
    const { error } = await sb.from("membres").update({ admin: a.checked }).eq("discord_id", a.dataset.adm);
    if (error) banner("Changement impossible."); else log(a.checked ? `a nommé ${m?.nom} admin du site` : `a retiré les droits d'admin du site à ${m?.nom}`);
    loaders.membres(); return; }
  const s = e.target.closest("[data-poste]"); if (!s || !isA()) return;
  const m = M.find(x => x.discord_id === s.dataset.poste);
  const { error } = await sb.from("membres").update({ poste: s.value }).eq("discord_id", s.dataset.poste);
  if (error) { banner("Changement de poste impossible."); } else log(`a passé ${m?.nom || "un membre"} au poste de ${posteLabel(s.value)}`);
  loaders.membres(); });
$("mTable").addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b || !isA()) return;
  const m = M.find(x => x.discord_id === b.dataset.rm);
  ask(`Retirer ${m?.nom || "ce membre"} ?`, "Il perdra immédiatement l'accès à l'espace équipe et disparaîtra de la page L'équipe.", async () => {
    const { error } = await sb.from("membres").delete().eq("discord_id", b.dataset.rm); if (error) throw error;
    log(`a retiré ${m?.nom || "un membre"} de l'équipe`); loaders.membres(); }, "", "Retirer"); });

/* ---------- Barème : statut ---------- */
function status(c) {
  if (c.exclu) return { l: c.exclu.type === "blacklist" ? "Blacklisté" : "Exclu", k:"bad", g:"bad" };
  for (const p of PH) {
    const n = N[c.id + "_p" + p.n];
    if (!n) return { l: "Phase " + p.n + " / 5", k:"run", g:"cours", cur:p.n };
    if (n.decision === "echec") return { l: "Éliminé · phase " + p.n, k:"bad", g:"bad" };
  }
  return { l:"Titularisé", k:"ok", g:"ok" };
}
const dr = (cid, n) => drafts[cid + "_p" + n] ||= { s:{}, note:"", chk:false, com:"" };
function total(p, d) {
  if (p.note) { const v = parseFloat(String(d.note).replace(",", ".")); return isNaN(v) ? null : Math.max(0, Math.min(20, v)); }
  if (p.crit.some(([k]) => d.s[k] == null)) return null;
  return p.crit.reduce((a, [k]) => a + d.s[k], 0);
}
function canOk(p, d) { const t = total(p, d); if (t == null) return false; if (p.min && t < p.min) return false; if (p.chk && !d.chk) return false; return true; }
const needTxt = (p, t) => p.min ? (t == null ? `Minimum requis : ${p.min}/20` : t >= p.min ? `Seuil atteint (${p.min}/20)` : `Sous le seuil de ${p.min}/20`) : "Décision du formateur";

/* ---------- Barème : rendu ---------- */
function renderCand() { if (!isF()) return; renderStats(); renderList(); renderDetail(); renderNoire(); }
function renderStats() {
  const g = { cours:0, ok:0, bad:0 }; C.forEach(c => g[status(c).g]++);
  $("stats").innerHTML = `<div class="stat"><b>${C.length}</b><span>Candidats</span></div><div class="stat"><b>${g.cours}</b><span>En cours</span></div><div class="stat g"><b>${g.ok}</b><span>Titularisés</span></div><div class="stat r"><b>${g.bad}</b><span>Éliminés / exclus</span></div>`;
}
function renderChips() { $("chips").innerHTML = FILTRES.map(([k, l]) => `<button class="chip" type="button" data-f="${k}" aria-pressed="${filt === k}">${l}</button>`).join(""); }
function renderList() {
  const q = $("q").value.trim().toLowerCase();
  const L = C.filter(c => (filt === "tous" || status(c).g === filt) && (!q || (c.nom + " " + (c.discord || "")).toLowerCase().includes(q))).sort((a, b) => ts(b.created_at) - ts(a.created_at));
  if (!L.length) { $("list").innerHTML = `<div class="empty">${C.length ? "Aucun candidat ne correspond." : "Aucun candidat pour l'instant. Ajoute le premier ci-dessus."}</div>`; return; }
  $("list").innerHTML = L.map(c => { const s = status(c);
    const pips = PH.map(p => { const n = N[c.id + "_p" + p.n]; return `<span class="pip ${n ? (n.decision === "valide" ? "v" : "e") : (s.cur === p.n ? "c" : "")}"></span>`; }).join("");
    return `<button class="item" type="button" data-c="${esc(c.id)}" aria-current="${sel === c.id}"><b>${esc(c.nom)}</b><span class="tag ${s.k}">${esc(s.l)}</span><span class="pips">${pips}</span></button>`; }).join("");
}
function phaseHTML(c, p, s) {
  const n = N[c.id + "_p" + p.n];
  let tag, body;
  if (n) {
    tag = n.decision === "valide" ? `<span class="tag ok">${p.yes || "Validée"}</span>` : `<span class="tag bad">${p.no || "Échec"}</span>`;
    const sc = p.note ? "" : p.crit.map(([k, l]) => `${esc(l)} : ${esc(n.scores?.[k] ?? "–")}/5`).join(" · ");
    body = `<dl class="done">${n.total != null ? `<dt>Note</dt><dd><b>${esc(n.total)}/20</b>${sc ? `<br><small>${sc}</small>` : ""}</dd>` : ""}${p.chk ? `<dt>${esc(p.chk)}</dt><dd>${n.chk ? "Oui" : "Non"}</dd>` : ""}<dt>Formateur</dt><dd>${esc(n.par_nom || "")}</dd><dt>Date</dt><dd>${esc(fmt(n.at))}</dd>${n.com ? `<dt>Commentaire</dt><dd>${esc(n.com)}</dd>` : ""}</dl>${isA() ? `<div class="row mt"><button class="btn ghost" type="button" data-undo="${p.n}">Annuler cette décision</button></div>` : ""}`;
  } else if (s.cur !== p.n) {
    tag = `<span class="tag lock">${s.g === "bad" ? "Fermée" : "Verrouillée"}</span>`;
    body = `<div class="lockmsg">${s.g === "bad" ? "Le parcours de ce candidat est terminé." : "Disponible une fois la phase " + (p.n - 1) + " validée."}</div>`;
  } else {
    tag = `<span class="tag run">À évaluer</span>`;
    const d = dr(c.id, p.n), t = total(p, d);
    const grid = p.note
      ? `<label class="f" for="nt">Note du questionnaire (sur 20)</label><input type="number" id="nt" data-k="note" min="0" max="20" step="0.5" inputmode="decimal" value="${esc(d.note)}" style="max-width:160px">`
      : p.crit.map(([k, l]) => `<div class="crit"><span>${esc(l)}</span><div class="seg" role="group" aria-label="${esc(l)}">${[0,1,2,3,4,5].map(v => `<button type="button" data-s="${k}" data-v="${v}" aria-pressed="${d.s[k] === v}">${v}</button>`).join("")}</div></div>`).join("");
    const nk = p.min && t != null ? (t >= p.min ? "ok" : "bad") : "";
    body = `${grid}<div class="total"><b id="tot">${t == null ? "–" : t}/20</b><span class="need ${nk}" id="need">${needTxt(p, t)}</span></div>
      ${p.chk ? `<label class="chk"><input type="checkbox" data-k="chk" ${d.chk ? "checked" : ""}> ${esc(p.chk)}</label>` : ""}
      <label class="f" for="com">Commentaire (facultatif)</label><textarea id="com" data-k="com" maxlength="600">${esc(d.com)}</textarea>
      <p class="note">Évalué par : <b>${esc(prof?.nom || "")}</b></p>
      <div class="row mt"><button class="btn ok" type="button" id="bOk" data-dec="valide" ${canOk(p, d) ? "" : "disabled"}>${p.yes || "Valider la phase"}</button><button class="btn no" type="button" data-dec="echec">${p.no || "Échec"}</button></div>`;
  }
  return `<div class="phase"><div class="ph-h"><h3>Phase ${p.n} · ${esc(p.t)}<small>${esc(p.h)}</small></h3>${tag}</div><div class="ph-b">${body}</div></div>`;
}
function renderDetail(force) {
  const c = C.find(x => x.id === sel);
  const sig = JSON.stringify([c, PH.map(p => c && N[c.id + "_p" + p.n]), prof?.poste]);
  if (!force && sig === lastSig) return; lastSig = sig;
  if (!c) { $("detail").innerHTML = `<div class="empty">Sélectionne un candidat dans la liste pour le noter, ou ajoutes-en un.</div>`; return; }
  const s = status(c);
  $("detail").innerHTML = `<div class="dh"><div><h2>${esc(c.nom)}</h2><div class="meta">${c.discord ? "Discord : " + esc(c.discord) + " · " : ""}Ajouté le ${esc(fmt(c.created_at))}${c.par_nom ? " par " + esc(c.par_nom) : ""}${c.exclu ? `<br><b>${c.exclu.type === "blacklist" ? "Blacklisté" : "Exclu"}</b> : ${esc(c.exclu.motif)} (${esc(c.exclu.par_nom || "")})` : ""}</div></div>
    <div class="row"><span class="tag ${s.k}">${esc(s.l)}</span>${c.exclu ? (isA() ? `<button class="btn ghost" type="button" id="unex">Lever l'exclusion</button>` : "") : `<button class="btn" type="button" id="ex">Exclure</button>`}${s.g === "ok" ? `<button class="btn ok" type="button" id="cert">Certificat</button>` : ""}${isA() ? `<button class="btn ghost" type="button" id="del">Supprimer</button>` : ""}</div></div>
    ${PH.map(p => phaseHTML(c, p, s)).join("")}
    <div class="coms"><h3>Notes internes</h3><p class="note" style="margin-top:0">Visibles uniquement par l'équipe. Ex : « retard à la phase 1 », « très bon en CQB ».</p>
      <div id="coms"></div>
      <form class="comform" id="comForm"><textarea id="comTxt" maxlength="800" placeholder="Ajouter une note…" aria-label="Nouvelle note interne"></textarea><button class="btn p" type="submit">Ajouter</button></form>
    </div>`;
  renderComs();
}

/* ---------- Notes internes ---------- */
function renderComs() {
  const box = $("coms"); if (!box || !sel) return;
  const L = K.filter(k => k.cand === sel);
  box.innerHTML = L.length ? L.map(k => `<div class="com">${avatarHTML(E.find(m => m.nom === k.par_nom)?.avatar, k.par_nom, "who-av")}<div><b>${esc(k.par_nom)}</b><time>${esc(fmt(k.at))}</time></div>${k.par === myId || isA() ? `<button class="btn ghost" type="button" data-delcom="${esc(k.id)}">Supprimer</button>` : ""}<p>${esc(k.texte)}</p></div>`).join("")
    : `<div class="empty">Aucune note pour l'instant.</div>`;
}
function refreshActions() {
  const c = C.find(x => x.id === sel); if (!c) return; const p = PH[status(c).cur - 1]; if (!p) return;
  const d = dr(c.id, p.n), t = total(p, d);
  if ($("tot")) $("tot").textContent = (t == null ? "–" : t) + "/20";
  if ($("need")) { $("need").className = "need " + (p.min && t != null ? (t >= p.min ? "ok" : "bad") : ""); $("need").textContent = needTxt(p, t); }
  if ($("bOk")) $("bOk").disabled = !canOk(p, d);
}

/* ---------- Barème : actions ---------- */
$("addForm").onsubmit = async e => { e.preventDefault(); if (!isF()) return;
  const nom = $("nNom").value.trim(), discord = $("nDisc").value.trim(); if (!nom) return;
  const bl = findBlack(nom, discord);
  if (bl) { banner(`⚠ ${bl.nom} est sur la liste noire (${bl.exclu.motif}). Ajout refusé.`); return; }
  if (C.some(c => c.nom.toLowerCase() === nom.toLowerCase())) { banner("Un candidat porte déjà ce pseudo."); return; }
  $("addBtn").disabled = true;
  const { data, error } = await sb.from("candidats").insert({ nom, discord, par: myId, par_nom: prof.nom }).select().single();
  if (error) banner("Impossible d'ajouter le candidat.");
  else { sel = data.id; $("nNom").value = ""; $("nDisc").value = ""; banner(""); log("a ajouté le candidat", data); await loaders.candidats(); renderDetail(true); }
  $("addBtn").disabled = false;
};
$("q").oninput = renderList;
$("chips").onclick = e => { const b = e.target.closest("[data-f]"); if (!b) return; filt = b.dataset.f; renderChips(); renderList(); };
$("list").onclick = e => { const b = e.target.closest("[data-c]"); if (!b) return; sel = b.dataset.c; renderList(); renderDetail(true);
  if (innerWidth < 900) $("detail").scrollIntoView({ behavior:"smooth", block:"start" }); };

$("detail").addEventListener("click", e => {
  const c = C.find(x => x.id === sel); if (!c) return; const s = status(c);
  const sb_ = e.target.closest("[data-s]");
  if (sb_) { dr(c.id, s.cur).s[sb_.dataset.s] = +sb_.dataset.v; sb_.parentNode.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b === sb_)); refreshActions(); return; }
  const db_ = e.target.closest("[data-dec]");
  if (db_ && !db_.disabled) {
    const p = PH[s.cur - 1], d = dr(c.id, p.n), dec = db_.dataset.dec, t = total(p, d), lab = dec === "valide" ? (p.yes || "Validée") : (p.no || "Échec");
    ask(`Phase ${p.n} : ${lab}`, dec === "valide" ? (p.n === 5 ? `${c.nom} sera titularisé au sein de la FIM Oméga-1.` : `${c.nom} passera à la phase ${p.n + 1}.`) : `${c.nom} sera éliminé. Une seule tentative est accordée : il devra refaire le formulaire au prochain recrutement.`,
      async () => { const sc = {}; (p.crit || []).forEach(([k]) => { if (d.s[k] != null) sc[k] = d.s[k]; });
        const { error } = await sb.from("notes").insert({ id: c.id + "_p" + p.n, cand: c.id, phase: p.n, scores: sc, total: t, chk: !!d.chk, decision: dec, com: d.com.trim(), par: myId, par_nom: prof.nom });
        if (error) { banner(error.code === "23505" ? "Une décision a déjà été prise pour cette phase par un autre formateur." : "Enregistrement impossible."); await loaders.notes(); return; }
        delete drafts[c.id + "_p" + p.n]; await loaders.notes(); renderDetail(true);
        log(dec === "valide" ? (p.n === 5 ? "a titularisé le candidat (phase 5 validée)" : `a validé la phase ${p.n}`) : `a mis en échec la phase ${p.n}`, c); }, "", lab);
    return;
  }
  const dc = e.target.closest("[data-delcom]");
  if (dc) { ask("Supprimer cette note ?", "Elle sera retirée définitivement.", async () => { const { error } = await sb.from("commentaires").delete().eq("id", dc.dataset.delcom); if (error) throw error; loaders.commentaires(); }, "", "Supprimer"); return; }
  if (e.target.id === "cert") { openCert(c); return; }
  const u = e.target.closest("[data-undo]");
  if (u && isA()) { const n = +u.dataset.undo;
    ask(`Annuler la phase ${n} ?`, "La décision sera effacée et la phase pourra être notée à nouveau. À utiliser seulement en cas d'erreur.", async () => {
      const { error } = await sb.from("notes").delete().eq("id", c.id + "_p" + n); if (error) throw error;
      await loaders.notes(); renderDetail(true); log(`a annulé la décision de la phase ${n}`, c); }, "", "Annuler la décision"); return; }
  if (e.target.id === "ex") {
    ask(`Exclure ${c.nom} ?`, "Le parcours du candidat s'arrête immédiatement.", async () => {
      const type = $("exT").value, motif = $("exM").value.trim() || $("exT").selectedOptions[0].textContent;
      const { error } = await sb.from("candidats").update({ exclu: { type: type === "leak" ? "blacklist" : "exclu", motif, par: myId, par_nom: prof.nom, at: new Date().toISOString() } }).eq("id", c.id);
      if (error) throw error; await loaders.candidats(); renderDetail(true);
      log(type === "leak" ? `a blacklisté le candidat (${motif})` : `a exclu le candidat (${motif})`, c); },
      `<label class="f" for="exT">Motif</label><select id="exT"><option value="ethique">Manquement à l'éthique / Code pénal</option><option value="comport">Troll / manque de respect</option><option value="leak">Leak de l'académie (blacklist)</option></select><label class="f" for="exM">Précisions</label><input type="text" id="exM" maxlength="120">`, "Exclure"); return; }
  if (e.target.id === "unex" && isA()) { ask("Lever l'exclusion ?", "Le candidat reprendra son parcours là où il s'était arrêté.", async () => {
      const { error } = await sb.from("candidats").update({ exclu: null }).eq("id", c.id); if (error) throw error;
      await loaders.candidats(); renderDetail(true); log("a levé l'exclusion du candidat", c); }, "", "Lever"); return; }
  if (e.target.id === "del" && isA()) { ask(`Supprimer ${c.nom} ?`, "Le candidat et toutes ses notes seront supprimés définitivement. L'historique est conservé.", async () => {
      const { error } = await sb.from("candidats").delete().eq("id", c.id); if (error) throw error;
      log("a supprimé le candidat", c); sel = null; await Promise.all([loaders.candidats(), loaders.notes()]); renderDetail(true); }, "", "Supprimer"); }
});
$("detail").addEventListener("submit", async e => {
  if (e.target.id !== "comForm") return; e.preventDefault();
  const c = C.find(x => x.id === sel), t = $("comTxt").value.trim(); if (!c || !t) return;
  const { error } = await sb.from("commentaires").insert({ cand: c.id, texte: t, par: myId, par_nom: prof.nom });
  if (error) { banner("Note impossible à enregistrer."); return; }
  $("comTxt").value = ""; loaders.commentaires();
});
$("detail").addEventListener("input", e => { const k = e.target.dataset.k; if (!k) return; const c = C.find(x => x.id === sel); if (!c) return;
  const d = dr(c.id, status(c).cur); d[k] = e.target.type === "checkbox" ? e.target.checked : e.target.value; refreshActions(); });

/* ---------- Formulaires ---------- */
const QTYPES = [["court","Réponse courte"],["long","Paragraphe"],["nombre","Nombre"],["choix","Choix unique"],["cases","Cases à cocher"],["roblox","Pseudo Roblox"],["discord","Pseudo Discord"]];
const qid = () => "q" + Math.random().toString(36).slice(2, 8);
const formUrl = id => location.origin + location.pathname + "#form-" + id;
const TPL_CANDIDATURE = () => [
  { id: qid(), label: "Pseudo Roblox", type: "roblox", requis: true, options: [] },
  { id: qid(), label: "Pseudo Discord", type: "discord", requis: true, options: [] },
  { id: qid(), label: "Quelles sont tes disponibilités ?", type: "long", requis: true, options: [] },
  { id: qid(), label: "As-tu déjà de l'expérience en RP Fondation SCP ? Laquelle ?", type: "long", requis: false, options: [] },
  { id: qid(), label: "Pourquoi veux-tu rejoindre l'Académie Oméga-1 ?", type: "long", requis: true, options: [] },
  { id: qid(), label: "Règlement", type: "cases", requis: true, options: ["J'ai lu et j'accepte le règlement de l'académie"] }
];
const answerOf = (f, r, type) => { const q = (f?.questions || []).find(q => q.type === type); return q ? String(r.data?.[q.id] ?? "").trim() : ""; };

// --- Côté public ---
function renderPubForms() {
  const open = Fm.filter(f => f.ouvert);
  $("homeForms").hidden = !open.length; $("pubFormsSec").hidden = !open.length;
  $("homeForms").innerHTML = open.length ? `<div class="wrap"><span>Formulaire${open.length > 1 ? "s" : ""} ouvert${open.length > 1 ? "s" : ""} :</span>${open.map(f => `<a class="btn sm light" href="#form-${esc(f.id)}">${esc(f.titre)}</a>`).join("")}</div>` : "";
  $("pubForms").innerHTML = open.map(f => `<a class="flink" href="#form-${esc(f.id)}"><div><b>${esc(f.titre)}</b>${f.description ? `<span>${esc(f.description.split("\n")[0].slice(0, 140))}</span>` : ""}</div><span class="btn sm light">Remplir</span></a>`).join("");
}
function renderPublicForm() {
  const f = Fm.find(x => x.id === curForm);
  if (!fmLoaded) { $("pfTitre").textContent = "Formulaire"; $("pfDesc").textContent = ""; $("pfBody").innerHTML = `<div class="empty">Chargement…</div>`; return; }
  if (!f) { $("pfTitre").textContent = "Formulaire introuvable"; $("pfDesc").textContent = ""; $("pfBody").innerHTML = `<p class="lead">Ce formulaire est fermé ou n'existe plus.</p><div class="row mt"><a class="btn light" href="#accueil">Retour à l'accueil</a></div>`; return; }
  $("pfTitre").textContent = f.titre; $("pfDesc").textContent = f.description || "";
  if (!f.ouvert && !isF()) { $("pfBody").innerHTML = `<p class="lead">Ce formulaire est actuellement fermé.</p>`; return; }
  let sent = false; try { sent = localStorage.getItem("sent_" + f.id) === "1"; } catch {}
  if (sent) { $("pfBody").innerHTML = `<div class="panel thanks"><h2>Merci !</h2><p class="lead" style="margin:0 auto">Ta réponse a bien été envoyée à l'équipe de l'académie.</p><div class="row mt" style="justify-content:center"><button class="btn ghost" type="button" id="pfAgain">Envoyer une autre réponse</button></div></div>`; return; }
  const field = q => {
    const req = q.requis ? ` <span class="req">*</span>` : "", n = esc(q.id);
    if (q.type === "long") return `<div class="q"><label for="${n}">${esc(q.label)}${req}</label><textarea id="${n}" name="${n}" maxlength="1500" ${q.requis ? "required" : ""}></textarea></div>`;
    if (q.type === "choix" || q.type === "cases") return `<fieldset class="q" style="border:0;padding:0;margin:0 0 22px"><legend class="ql">${esc(q.label)}${req}</legend><div class="opts">${(q.options || []).map(o => `<label class="chk"><input type="${q.type === "choix" ? "radio" : "checkbox"}" name="${n}" value="${esc(o)}"> ${esc(o)}</label>`).join("")}</div></fieldset>`;
    const hint = q.type === "roblox" ? `<span class="hint">Ton nom d'utilisateur Roblox exact (pas le nom affiché).</span>` : q.type === "discord" ? `<span class="hint">Ton pseudo Discord, pour que l'équipe puisse te contacter.</span>` : "";
    return `<div class="q"><label for="${n}">${esc(q.label)}${req}${hint}</label><input type="${q.type === "nombre" ? "number" : "text"}" id="${n}" name="${n}" maxlength="${q.type === "roblox" ? 20 : 200}" ${q.requis ? "required" : ""} autocomplete="off"></div>`;
  };
  $("pfBody").innerHTML = `<form class="pform" id="pf" novalidate>${!f.ouvert ? `<p class="note">Aperçu réservé à l'équipe : ce formulaire est fermé au public.</p>` : ""}
    ${(f.questions || []).map(field).join("")}
    <div class="hp" aria-hidden="true"><label>Ne pas remplir<input type="text" name="site_web" tabindex="-1" autocomplete="off"></label></div>
    <p class="msg" id="pfMsg"></p>
    <div class="row mt"><button class="btn p" type="submit" id="pfBtn" ${f.ouvert ? "" : "disabled"}>Envoyer</button></div>
    <p class="note">Les réponses ne sont visibles que par l'équipe de l'académie.</p></form>`;
}
$("pfBody").addEventListener("click", e => { if (e.target.id === "pfAgain") { try { localStorage.removeItem("sent_" + curForm); } catch {} renderPublicForm(); } });
$("pfBody").addEventListener("submit", async e => {
  if (e.target.id !== "pf") return; e.preventDefault();
  const f = Fm.find(x => x.id === curForm); if (!f || !f.ouvert) return;
  const fd = new FormData(e.target); if (fd.get("site_web")) return;   // robot
  const data = {}; let err = "";
  for (const q of f.questions || []) {
    let v = q.type === "cases" ? fd.getAll(q.id) : String(fd.get(q.id) ?? "").trim();
    if (q.requis && (!v || (Array.isArray(v) && !v.length))) { err = `Réponds à : « ${q.label} »`; break; }
    if (q.type === "roblox" && v && !/^[A-Za-z0-9_]{3,20}$/.test(v)) { err = "Le pseudo Roblox doit faire 3 à 20 caractères (lettres, chiffres et _)."; break; }
    if (q.type === "nombre" && v && isNaN(Number(v))) { err = `« ${q.label} » doit être un nombre.`; break; }
    if (v && (!Array.isArray(v) || v.length)) data[q.id] = v;
  }
  if (err) { $("pfMsg").textContent = err; return; }
  $("pfBtn").disabled = true; $("pfMsg").textContent = "";
  const { error } = await sb.from("reponses").insert({ form: f.id, data });
  if (error) { $("pfMsg").textContent = "Envoi impossible : le formulaire est peut-être fermé. Réessaie plus tard."; $("pfBtn").disabled = false; return; }
  try { localStorage.setItem("sent_" + f.id, "1"); } catch {}
  renderPublicForm(); window.scrollTo(0, 0);
});

// --- Côté équipe ---
function renderForms() {
  const pend = Rp.filter(r => r.statut === "attente").length;
  $("repBadge").hidden = !pend; $("repBadge").textContent = pend;
  if (!isF()) return;
  $("fList").innerHTML = Fm.length ? Fm.map(f => { const n = Rp.filter(r => r.form === f.id && r.statut === "attente").length;
    return `<button class="item" type="button" data-form="${esc(f.id)}" aria-current="${fSel === f.id && !fEdit}"><b>${esc(f.titre)}</b><span class="tag ${f.ouvert ? "ok" : "lock"}">${f.ouvert ? "Ouvert" : "Fermé"}</span>${n ? `<span class="meta" style="grid-column:1/-1;margin:0">${n} réponse${n > 1 ? "s" : ""} à traiter</span>` : ""}</button>`; }).join("")
    : `<div class="empty">Aucun formulaire.${isA() ? " Crée le premier avec le bouton au-dessus." : ""}</div>`;
  if (fEdit) return;   // ne pas écraser le formulaire en cours d'édition
  renderFormMain();
}
function renderFormMain() {
  const f = Fm.find(x => x.id === fSel);
  if (!f) { $("fMain").innerHTML = `<div class="empty">Choisis un formulaire dans la liste pour voir ses réponses.</div>`; return; }
  const all = Rp.filter(r => r.form === f.id), L = all.filter(r => fFilt === "tous" || r.statut === fFilt);
  const hasRbx = (f.questions || []).some(q => q.type === "roblox");
  const ST = { attente: ["À traiter", "run"], accepte: ["Acceptée", "ok"], refuse: ["Refusée", "bad"], traite: ["Traitée", "lock"] };
  const card = r => {
    const rbx = answerOf(f, r, "roblox"), dsc = answerOf(f, r, "discord"), bl = (rbx || dsc) ? findBlack(rbx, dsc) : null;
    const known = new Set((f.questions || []).map(q => q.id));
    const rows = (f.questions || []).filter(q => r.data?.[q.id] != null).map(q => `<dt>${esc(q.label)}</dt><dd>${esc(Array.isArray(r.data[q.id]) ? r.data[q.id].join(", ") : r.data[q.id])}</dd>`).join("")
      + Object.keys(r.data || {}).filter(k => !known.has(k)).map(k => `<dt>(question supprimée)</dt><dd>${esc(r.data[k])}</dd>`).join("");
    const st = ST[r.statut] || ST.attente;
    const acts = r.statut === "attente"
      ? `${hasRbx ? `<button class="btn ok sm" type="button" data-acc="${esc(r.id)}" ${bl ? "disabled" : ""}>Accepter → barème</button>` : `<button class="btn ok sm" type="button" data-trt="${esc(r.id)}">Marquer comme traitée</button>`}<button class="btn no sm" type="button" data-ref="${esc(r.id)}">Refuser</button>`
      : `<span class="note" style="margin:0">${esc(st[0])} par ${esc(r.traite_nom || "")} le ${esc(fmt(r.traite_at))}${r.motif ? " · Motif : " + esc(r.motif) : ""}</span>`;
    return `<div class="rep"><div class="rep-h"><div><b>${esc(rbx || dsc || "Réponse")}</b><div class="meta" style="margin-top:2px">Reçue le ${esc(fmt(r.at))}</div></div><span class="tag ${st[1]}">${st[0]}</span></div>
      ${bl ? `<p class="warn">⚠ Sur la liste noire : ${esc(bl.nom)} (${esc(bl.exclu.motif)})</p>` : ""}
      ${!bl && rbx && C.some(c => norm(c.nom) === norm(rbx)) ? `<p class="note">Ce pseudo est déjà dans les candidats.</p>` : ""}
      <dl>${rows || "<dt>—</dt><dd>Réponse vide</dd>"}</dl>
      <div class="row mt">${acts}${isA() ? `<button class="btn ghost sm" type="button" data-delrep="${esc(r.id)}">Supprimer</button>` : ""}</div></div>`;
  };
  const cnt = k => all.filter(r => k === "tous" || r.statut === k).length;
  $("fMain").innerHTML = `<div class="dh"><div><h2>${esc(f.titre)}</h2>${f.description ? `<div class="meta">${esc(f.description)}</div>` : ""}
      <div class="linkbox"><code>${esc(formUrl(f.id))}</code><button class="btn sm light" type="button" id="fCopy">Copier le lien</button><a class="btn sm ghost" href="#form-${esc(f.id)}">Voir</a></div></div>
    <div class="row"><span class="tag ${f.ouvert ? "ok" : "lock"}">${f.ouvert ? "Ouvert" : "Fermé"}</span>${isA() ? `<button class="btn sm ${f.ouvert ? "light" : "ok"}" type="button" id="fToggle">${f.ouvert ? "Fermer" : "Ouvrir"}</button><button class="btn sm light" type="button" id="fEditBtn">Modifier</button><button class="btn sm ghost" type="button" id="fDel">Supprimer</button>` : ""}</div></div>
    <div class="chips">${[["attente","À traiter"],["accepte","Acceptées"],["refuse","Refusées"],["traite","Traitées"],["tous","Toutes"]].map(([k, l]) => `<button class="chip" type="button" data-ff="${k}" aria-pressed="${fFilt === k}">${l} (${cnt(k)})</button>`).join("")}</div>
    ${L.length ? L.map(card).join("") : `<div class="empty">Aucune réponse ici.</div>`}`;
}
function renderBuilder() {
  const e = fEdit;
  $("fMain").innerHTML = `<h2 class="h-md">${e.id ? "Modifier le formulaire" : "Nouveau formulaire"}</h2>
    <label class="f" for="fbT">Titre</label><input type="text" id="fbT" maxlength="100" value="${esc(e.titre)}" placeholder="Ex : Candidature à l'Académie Oméga-1">
    <label class="f" for="fbD">Description (facultatif)</label><textarea id="fbD" maxlength="1500" placeholder="Ce que le visiteur doit savoir avant de répondre">${esc(e.description)}</textarea>
    <div class="row mt"><h3 class="h-sm" style="margin:0 auto 0 0">Questions</h3>${!e.questions.length ? `<button class="btn sm light" type="button" id="fbTpl">Utiliser le modèle « Candidature »</button>` : ""}</div>
    <div id="fbQs">${e.questions.map((q, i) => `<div class="qed" data-i="${i}">
      <div class="qrow"><input type="text" data-k="label" maxlength="200" value="${esc(q.label)}" placeholder="Question ${i + 1}" aria-label="Intitulé de la question ${i + 1}">
      <select data-k="type" aria-label="Type de réponse">${QTYPES.map(([k, l]) => `<option value="${k}" ${q.type === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${q.type === "choix" || q.type === "cases" ? `<textarea data-k="options" style="margin-top:8px;min-height:70px" placeholder="Une option par ligne" aria-label="Options">${esc((q.options || []).join("\n"))}</textarea>` : ""}
      <div class="qbar"><label class="chk"><input type="checkbox" data-k="requis" ${q.requis ? "checked" : ""}> Obligatoire</label>
      <button class="btn ghost" type="button" data-act="up" ${i ? "" : "disabled"} aria-label="Monter">↑</button><button class="btn ghost" type="button" data-act="down" ${i < e.questions.length - 1 ? "" : "disabled"} aria-label="Descendre">↓</button><button class="btn ghost" type="button" data-act="del">Supprimer</button></div></div>`).join("")}</div>
    <div class="row mt"><button class="btn light" type="button" id="fbAdd">+ Ajouter une question</button></div>
    <p class="note">Astuce : avec une question de type « Pseudo Roblox », tu pourras accepter une réponse et l'envoyer directement dans le barème.</p>
    <p class="msg" id="fbMsg"></p>
    <div class="row mt"><button class="btn p" type="button" id="fbSave">Enregistrer</button><button class="btn ghost" type="button" id="fbCancel">Annuler</button></div>`;
}
$("fNew").onclick = () => { if (!isA()) return; fEdit = { id: null, titre: "", description: "", questions: [] }; fSel = null; renderForms(); renderBuilder(); };
$("fList").onclick = e => { const b = e.target.closest("[data-form]"); if (!b) return; fSel = b.dataset.form; fEdit = null; fFilt = "attente"; renderForms(); };
$("fMain").addEventListener("input", e => { if (!fEdit) return;
  if (e.target.id === "fbT") fEdit.titre = e.target.value; else if (e.target.id === "fbD") fEdit.description = e.target.value;
  const box = e.target.closest("[data-i]"), k = e.target.dataset.k; if (!box || !k) return;
  const q = fEdit.questions[+box.dataset.i];
  if (k === "requis") q.requis = e.target.checked;
  else if (k === "options") q.options = e.target.value.split("\n").map(x => x.trim()).filter(Boolean);
  else if (k === "type") { q.type = e.target.value; if (q.type === "roblox" || q.type === "discord") q.requis = true; renderBuilder(); }
  else q[k] = e.target.value;
});
$("fMain").addEventListener("change", e => { if (fEdit && e.target.dataset.k === "type") { /* déjà géré par input */ } });
$("fMain").addEventListener("click", async e => {
  const t = e.target;
  // --- éditeur ---
  if (fEdit) {
    const box = t.closest("[data-i]"), act = t.dataset.act;
    if (box && act) { const i = +box.dataset.i, Q = fEdit.questions;
      if (act === "del") Q.splice(i, 1); if (act === "up" && i) [Q[i - 1], Q[i]] = [Q[i], Q[i - 1]]; if (act === "down" && i < Q.length - 1) [Q[i + 1], Q[i]] = [Q[i], Q[i + 1]];
      renderBuilder(); return; }
    if (t.id === "fbAdd") { fEdit.questions.push({ id: qid(), label: "", type: "court", requis: false, options: [] }); renderBuilder(); $("fbQs").lastElementChild?.querySelector("input")?.focus(); return; }
    if (t.id === "fbTpl") { fEdit.questions = TPL_CANDIDATURE(); if (!fEdit.titre) fEdit.titre = "Candidature à l'Académie Oméga-1"; renderBuilder(); return; }
    if (t.id === "fbCancel") { fEdit = null; renderForms(); return; }
    if (t.id === "fbSave") {
      const e2 = fEdit, msg = m => $("fbMsg").textContent = m;
      if (!e2.titre.trim()) return msg("Donne un titre au formulaire.");
      if (!e2.questions.length) return msg("Ajoute au moins une question.");
      if (e2.questions.some(q => !q.label.trim())) return msg("Chaque question doit avoir un intitulé.");
      if (e2.questions.some(q => (q.type === "choix" || q.type === "cases") && !(q.options || []).length)) return msg("Les questions à choix ont besoin d'au moins une option.");
      if (e2.questions.filter(q => q.type === "roblox").length > 1) return msg("Un seul champ « Pseudo Roblox » par formulaire.");
      const row = { titre: e2.titre.trim(), description: e2.description.trim(), questions: e2.questions.map(q => ({ id: q.id, label: q.label.trim(), type: q.type, requis: !!q.requis, options: q.type === "choix" || q.type === "cases" ? q.options : [] })) };
      const res = e2.id ? await sb.from("formulaires").update(row).eq("id", e2.id).select().single()
                        : await sb.from("formulaires").insert({ ...row, ouvert: false, cree_par: myId, cree_nom: prof.nom }).select().single();
      if (res.error) return msg("Enregistrement impossible (droits admin requis).");
      log(e2.id ? `a modifié le formulaire « ${row.titre} »` : `a créé le formulaire « ${row.titre} »`);
      fSel = res.data.id; fEdit = null; await loaders.formulaires(); return;
    }
    return;
  }
  // --- réponses ---
  const f = Fm.find(x => x.id === fSel); if (!f) return;
  const ff = t.closest("[data-ff]"); if (ff) { fFilt = ff.dataset.ff; renderFormMain(); return; }
  if (t.id === "fCopy") { try { await navigator.clipboard.writeText(formUrl(f.id)); t.textContent = "Copié !"; } catch { t.textContent = "Sélectionne le lien"; } return; }
  if (t.id === "fToggle" && isA()) { const { error } = await sb.from("formulaires").update({ ouvert: !f.ouvert }).eq("id", f.id); if (error) return banner("Changement impossible.");
    log(`${f.ouvert ? "a fermé" : "a ouvert"} le formulaire « ${f.titre} »`); loaders.formulaires(); return; }
  if (t.id === "fEditBtn" && isA()) { fEdit = { id: f.id, titre: f.titre, description: f.description || "", questions: JSON.parse(JSON.stringify(f.questions || [])) }; renderForms(); renderBuilder(); return; }
  if (t.id === "fDel" && isA()) { ask(`Supprimer « ${f.titre} » ?`, "Le formulaire et toutes ses réponses seront supprimés définitivement.", async () => {
      const { error } = await sb.from("formulaires").delete().eq("id", f.id); if (error) throw error;
      log(`a supprimé le formulaire « ${f.titre} »`); fSel = null; await Promise.all([loaders.formulaires(), loaders.reponses()]); }, "", "Supprimer"); return; }
  const id = t.dataset.acc || t.dataset.ref || t.dataset.trt || t.dataset.delrep; if (!id) return;
  const r = Rp.find(x => x.id === id); if (!r) return;
  const who = answerOf(f, r, "roblox") || answerOf(f, r, "discord") || "cette réponse";
  const done = (statut, extra = {}) => sb.from("reponses").update({ statut, traite_par: myId, traite_nom: prof.nom, traite_at: new Date().toISOString(), ...extra }).eq("id", r.id);
  if (t.dataset.acc) {
    const rbx = answerOf(f, r, "roblox"), dsc = answerOf(f, r, "discord");
    if (findBlack(rbx, dsc)) return banner("Cette personne est sur la liste noire : acceptation refusée.");
    ask(`Accepter ${rbx} ?`, `${rbx} sera ajouté dans le barème, à la phase 1.`, async () => {
      let cand = C.find(c => norm(c.nom) === norm(rbx));
      if (!cand) { const { data, error } = await sb.from("candidats").insert({ nom: rbx, discord: dsc, par: myId, par_nom: prof.nom }).select().single(); if (error) throw error; cand = data; }
      const { error } = await done("accepte", { cand: cand.id }); if (error) throw error;
      log(`a accepté la candidature (formulaire « ${f.titre} »)`, cand); await Promise.all([loaders.reponses(), loaders.candidats()]); }, "", "Accepter");
  } else if (t.dataset.ref) {
    ask(`Refuser ${who} ?`, "Tu peux préciser un motif (visible uniquement par l'équipe).", async () => {
      const { error } = await done("refuse", { motif: ($("refM")?.value || "").trim().slice(0, 300) }); if (error) throw error;
      log(`a refusé ${who} (formulaire « ${f.titre} »)`); loaders.reponses(); },
      `<label class="f" for="refM">Motif (facultatif)</label><input type="text" id="refM" maxlength="300">`, "Refuser");
  } else if (t.dataset.trt) {
    const { error } = await done("traite"); if (error) return banner("Action impossible."); loaders.reponses();
  } else if (t.dataset.delrep && isA()) {
    ask("Supprimer cette réponse ?", "Elle sera supprimée définitivement.", async () => { const { error } = await sb.from("reponses").delete().eq("id", r.id); if (error) throw error; loaders.reponses(); }, "", "Supprimer");
  }
});

/* ---------- Liste noire ---------- */
const norm = s => String(s || "").trim().toLowerCase().replace(/^@/, "");
const blackList = () => C.filter(c => c.exclu?.type === "blacklist");
function findBlack(nom, discord) {
  const n = norm(nom), d = norm(discord);
  return blackList().find(c => (n && norm(c.nom) === n) || (d && norm(c.discord) === d));
}
function renderNoire() {
  if (!isF()) return;
  const q = norm($("blq").value);
  const all = blackList().sort((a, b) => ts(b.exclu.at) - ts(a.exclu.at));
  const L = all.filter(c => !q || norm(c.nom).includes(q) || norm(c.discord).includes(q));
  $("blHint").textContent = q ? (L.length ? `${L.length} résultat(s) sur la liste noire.` : "✓ Ce pseudo n'est pas sur la liste noire.") : `${all.length} personne(s) sur la liste noire.`;
  $("blTable").innerHTML = L.length ? `<thead><tr><th>Pseudo Roblox</th><th>Discord</th><th>Motif</th><th>Par</th><th>Date</th>${isA() ? "<th></th>" : ""}</tr></thead><tbody>${L.map(c => `<tr>
    <td><b>${esc(c.nom)}</b></td><td>${esc(c.discord)}</td><td>${esc(c.exclu.motif)}</td><td>${esc(c.exclu.par_nom || "")}</td><td>${esc(fmt(c.exclu.at))}</td>
    ${isA() ? `<td><button class="btn ghost sm" type="button" data-unbl="${esc(c.id)}">Retirer</button></td>` : ""}</tr>`).join("")}</tbody>`
    : `<tbody><tr><td class="empty">${all.length ? "Personne ne correspond." : "La liste noire est vide."}</td></tr></tbody>`;
}
$("blq").oninput = renderNoire;
$("blForm").onsubmit = async e => { e.preventDefault(); if (!isF()) return;
  const nom = $("blNom").value.trim(), discord = $("blDisc").value.trim(), motif = $("blMotif").value.trim(); if (!nom || !motif) return;
  const exclu = { type: "blacklist", motif, par: myId, par_nom: prof.nom, at: new Date().toISOString() };
  const ex = C.find(c => norm(c.nom) === norm(nom));
  const { error } = ex ? await sb.from("candidats").update({ exclu, discord: ex.discord || discord }).eq("id", ex.id)
                       : await sb.from("candidats").insert({ nom, discord, par: myId, par_nom: prof.nom, exclu });
  if (error) { banner("Ajout à la liste noire impossible."); return; }
  ["blNom","blDisc","blMotif"].forEach(i => $(i).value = ""); banner("");
  log(`a ajouté ${nom} à la liste noire (${motif})`); loaders.candidats();
};
$("blTable").addEventListener("click", e => { const b = e.target.closest("[data-unbl]"); if (!b || !isA()) return;
  const c = C.find(x => x.id === b.dataset.unbl);
  ask(`Retirer ${c?.nom} de la liste noire ?`, "La personne pourra de nouveau être ajoutée comme candidat.", async () => {
    const { error } = await sb.from("candidats").update({ exclu: null }).eq("id", b.dataset.unbl); if (error) throw error;
    log(`a retiré ${c?.nom} de la liste noire`); await loaders.candidats(); }, "", "Retirer"); });

/* ---------- Certificat de titularisation ---------- */
let certBlob = null, certName = "";
const logoImg = new Image(); logoImg.src = "logo.jpg";
async function openCert(c) {
  const n5 = N[c.id + "_p5"]; if (!n5) return;
  $("certMsg").textContent = ""; $("certOv").classList.add("on");
  try { await Promise.all([document.fonts.load('500 120px "Fraunces"'), document.fonts.load('italic 500 40px "Fraunces"'), document.fonts.load('600 26px "Hanken Grotesk"')]); } catch {}
  if (!logoImg.complete) await new Promise(r => { logoImg.onload = logoImg.onerror = r; });
  const cv = $("certCv"), x = cv.getContext("2d"), W = cv.width, H = cv.height;
  // fond
  const g = x.createRadialGradient(W * .5, H * .2, 50, W * .5, H * .5, W * .75);
  g.addColorStop(0, "#173025"); g.addColorStop(1, "#0b1510");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // cadre
  x.strokeStyle = "rgba(166,227,189,.55)"; x.lineWidth = 2; x.strokeRect(40, 40, W - 80, H - 80);
  x.strokeStyle = "rgba(166,227,189,.2)"; x.lineWidth = 1; x.strokeRect(56, 56, W - 112, H - 112);
  // emblème
  const R = 92, cx = W / 2, cy = 190;
  x.save(); x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.clip();
  if (logoImg.naturalWidth) x.drawImage(logoImg, cx - R, cy - R, R * 2, R * 2); x.restore();
  x.beginPath(); x.arc(cx, cy, R + 8, 0, Math.PI * 2); x.strokeStyle = "rgba(255,255,255,.25)"; x.lineWidth = 2; x.stroke();
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  x.fillStyle = "#a6e3bd"; x.font = '600 22px "Hanken Grotesk", sans-serif';
  x.fillText("A C A D É M I E   O M É G A - 1   ·   F O N D A T I O N   S C P", cx, 340);
  x.fillStyle = "#eef3ef"; x.font = '500 64px "Fraunces", Georgia, serif';
  x.fillText("Certificat de titularisation", cx, 420);
  x.fillStyle = "#9db3a5"; x.font = 'italic 500 30px "Fraunces", Georgia, serif';
  x.fillText("décerné à", cx, 490);
  // nom (taille adaptée à la longueur)
  let fs = 120; x.font = `500 ${fs}px "Fraunces", Georgia, serif`;
  while (x.measureText(c.nom).width > W - 260 && fs > 50) { fs -= 6; x.font = `500 ${fs}px "Fraunces", Georgia, serif`; }
  x.fillStyle = "#ffffff"; x.fillText(c.nom, cx, 610);
  x.fillStyle = "rgba(166,227,189,.6)"; x.fillRect(cx - 120, 645, 240, 2);
  x.fillStyle = "#c9d6ce"; x.font = '400 28px "Hanken Grotesk", sans-serif';
  x.fillText("pour avoir validé l'ensemble de la formation de l'Académie", cx, 710);
  x.fillText("et intégré la Force d'Intervention Mobile Oméga-1.", cx, 750);
  // bas : date, évaluateur, délivré par
  const d = new Date(n5.at).toLocaleDateString("fr-BE", { day: "numeric", month: "long", year: "numeric" });
  const cols = [["Date", d], ["Évalué par", n5.par_nom || "—"], ["Délivré par", prof?.nom || "—"]];
  cols.forEach(([k, v], i) => { const px = W * (i + 1) / 4;
    x.fillStyle = "#6f8a7a"; x.font = '600 20px "Hanken Grotesk", sans-serif'; x.fillText(k.toUpperCase(), px, 850);
    x.fillStyle = "#eef3ef"; x.font = '500 30px "Fraunces", Georgia, serif'; x.fillText(v, px, 892); });
  x.fillStyle = "#6f8a7a"; x.font = 'italic 500 22px "Fraunces", Georgia, serif';
  x.fillText("Sécuriser. Contenir. Protéger.", cx, 940);
  x.textAlign = "right"; x.font = '500 16px "Hanken Grotesk", sans-serif';
  x.fillText("N° OM1-" + c.id.slice(0, 8).toUpperCase(), W - 80, H - 72);
  certName = "certificat-" + c.nom.replace(/[^a-z0-9_-]+/gi, "_") + ".png";
  certBlob = await new Promise(r => cv.toBlob(r, "image/png"));
}
$("certDl").onclick = () => { if (!certBlob) return; const u = URL.createObjectURL(certBlob), a = document.createElement("a");
  a.href = u; a.download = certName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
$("certCp").onclick = async () => { if (!certBlob) return;
  try { await navigator.clipboard.write([new ClipboardItem({ "image/png": certBlob })]); $("certMsg").textContent = "Copié ! Colle-le sur Discord avec Ctrl + V."; }
  catch { $("certMsg").textContent = "Copie impossible sur ce navigateur : utilise Télécharger."; } };
$("certClose").onclick = () => $("certOv").classList.remove("on");
$("certOv").onclick = e => { if (e.target.id === "certOv") $("certOv").classList.remove("on"); };

/* ---------- Historique ---------- */
function renderLog() {
  const q = $("hq").value.trim().toLowerCase();
  const L = J.filter(j => !q || ((j.cand_nom || "") + " " + (j.par_nom || "") + " " + j.texte).toLowerCase().includes(q));
  $("log").innerHTML = L.length ? L.map(j => `<li><time>${esc(fmt(j.at))}</time><span><b>${esc(j.par_nom)}</b> ${esc(j.texte)}${j.cand_nom ? ` : <b>${esc(j.cand_nom)}</b>` : ""}</span></li>`).join("") : `<li class="empty">${J.length ? "Rien ne correspond." : "Aucune action pour l'instant."}</li>`;
}
$("hq").oninput = renderLog;

/* ---------- Fenêtre de confirmation ---------- */
let mCb = null;
function ask(t, p, cb, extra, label) { $("mT").textContent = t; $("mP").textContent = p; $("mX").innerHTML = extra || ""; $("mYes").textContent = label || "Confirmer"; mCb = cb; $("ov").classList.add("on"); $("mNo").focus(); }
function closeM() { $("ov").classList.remove("on"); mCb = null; }
$("mNo").onclick = closeM;
$("ov").onclick = e => { if (e.target.id === "ov") closeM(); };
addEventListener("keydown", e => { if (e.key === "Escape") { closeM(); $("certOv").classList.remove("on"); } });
$("mYes").onclick = async () => { const cb = mCb; $("mYes").disabled = true;
  try { if (cb) await cb(); } catch { banner("L'action a échoué. Vérifie tes droits et ta connexion."); }
  $("mYes").disabled = false; closeM(); };

/* ---------- Démarrage ---------- */
renderChips(); renderWho(); renderTeam(); renderRecru(); renderAnn(); route();
if (sb) {
  loaders.site(); loaders.annonces(); loaders.equipe(); loaders.formulaires();
  sb.channel("academie").on("postgres_changes", { event: "*", schema: "public" }, p => {
    refetch(p.table); if (p.table === "site") refetch("site");
  }).subscribe();
  let first = true;
  sb.auth.onAuthStateChange((ev, session) => {
    // Évite les rechargements inutiles quand seul le jeton est rafraîchi
    if (!first && ev === "TOKEN_REFRESHED") return; first = false;
    setTimeout(() => setUser(session?.user), 0);
  });
} else { R = {}; renderRecru(); }
