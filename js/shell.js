/* 인트로·온보딩·인사·햅틱. 앱의 첫인상을 담당합니다.
 * - 인트로: 콜드 스타트(이 탭 세션의 첫 실행)에만 전부 재생, 탭하면 건너뜀, 모션 축소 존중
 * - 온보딩: 처음 한 번, 메뉴에서 다시 볼 수 있음 (localStorage dd.onboarded)
 * - 테스트: sessionStorage.dd.introPlayed, localStorage.dd.onboarded, ?skipShell=1, ?intro=1
 */
(function () {
  const INTRO_MS = 2200;
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  function q(flag) { return new URLSearchParams(location.search).has(flag); }
  function introPlayed() { try { return !!sessionStorage.getItem("dd.introPlayed"); } catch { return false; } }
  function markIntroPlayed() { try { sessionStorage.setItem("dd.introPlayed", "1"); } catch {} }
  function isOnboarded() { try { return localStorage.getItem("dd.onboarded") === "1"; } catch { return false; } }
  function markOnboarded() { try { localStorage.setItem("dd.onboarded", "1"); } catch {} }

  function shouldPlayIntro() {
    if (q("skipShell") || q("skipIntro")) return false;
    if (q("intro")) return true;
    if (introPlayed()) return false;
    return true;
  }
  function shouldShowOnboard() {
    if (q("skipShell")) return false;
    if (q("onboard")) return true;
    return !isOnboarded();
  }

  async function haptic(style = "Light") {
    try {
      const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (H && H.impact) await H.impact({ style });
    } catch {}
  }

  function greeting(d = new Date()) {
    const h = d.getHours();
    if (h >= 5 && h < 11) return "좋은 아침이에요";
    if (h < 17) return "좋은 오후예요";
    if (h < 21) return "좋은 저녁이에요";
    return "좋은 밤이에요";
  }

  function hideNativeSplash() {
    try {
      const S = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SplashScreen;
      if (S && S.hide) S.hide({ fadeOutDuration: 200 });
    } catch {}
  }

  function endShell() {
    document.documentElement.classList.remove("shell-pending", "play-intro");
    document.body.classList.remove("booting");
    const intro = $("#intro");
    if (intro) { intro.classList.add("is-done"); intro.hidden = true; intro.setAttribute("aria-hidden", "true"); }
    const board = $("#onboard");
    if (board) { board.hidden = true; board.setAttribute("aria-hidden", "true"); }
    hideNativeSplash();
  }

  function playIntro() {
    return new Promise((resolve) => {
      const el = $("#intro");
      if (!el) { markIntroPlayed(); resolve(); return; }
      el.hidden = false;
      el.classList.toggle("reduced", REDUCED);
      el.setAttribute("aria-hidden", "false");
      hideNativeSplash();
      let done = false;
      const finish = () => {
        if (done) return; done = true;
        markIntroPlayed();
        el.classList.add("is-leaving");
        const leave = REDUCED ? 0 : 280;
        setTimeout(() => { el.hidden = true; el.classList.add("is-done"); el.setAttribute("aria-hidden", "true"); document.documentElement.classList.remove("play-intro"); resolve(); }, leave);
      };
      const ms = REDUCED ? 400 : INTRO_MS;
      const t = setTimeout(finish, ms);
      el.addEventListener("click", () => { haptic("Light"); clearTimeout(t); finish(); }, { once: true });
      el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " " || e.key === "Escape") { e.preventDefault(); clearTimeout(t); finish(); } });
    });
  }

  function goToCard(i) {
    const scroller = $("#onboard-scroller");
    const cards = $$(".onboard-card", scroller);
    const n = Math.max(0, Math.min(cards.length - 1, i));
    const card = cards[n];
    if (card) card.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", inline: "start", block: "nearest" });
    updateDots(n);
    const last = n === cards.length - 1;
    $("#onboard-next").textContent = last ? "시작하기" : "다음";
    $("#onboard-next").dataset.last = last ? "1" : "0";
    $("#onboard-back").hidden = n === 0;
    const mic = $("#onboard-mic"); if (mic) mic.hidden = !last;
  }
  function currentCard() {
    const scroller = $("#onboard-scroller");
    if (!scroller) return 0;
    const w = scroller.clientWidth || 1;
    return Math.round(scroller.scrollLeft / w);
  }
  function updateDots(i) {
    $$(".onboard-dots button").forEach((b, k) => {
      b.classList.toggle("on", k === i);
      b.setAttribute("aria-selected", String(k === i));
    });
  }

  async function requestMic() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return "unsupported";
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      return "granted";
    } catch (e) {
      const name = (e && (e.name || e.message)) || "";
      if (/NotAllowed|Permission|Denied/i.test(name)) return "denied";
      return "error";
    }
  }

  function showOnboard() {
    return new Promise((resolve) => {
      const el = $("#onboard");
      if (!el) { markOnboarded(); resolve(); return; }
      el.hidden = false;
      el.setAttribute("aria-hidden", "false");
      hideNativeSplash();
      goToCard(0);
      const finish = () => {
        markOnboarded();
        el.classList.add("is-leaving");
        setTimeout(() => { el.hidden = true; el.setAttribute("aria-hidden", "true"); resolve(); }, REDUCED ? 0 : 240);
      };
      $("#onboard-next").onclick = () => {
        haptic("Light");
        if ($("#onboard-next").dataset.last === "1") finish();
        else goToCard(currentCard() + 1);
      };
      $("#onboard-back").onclick = () => { haptic("Light"); goToCard(currentCard() - 1); };
      $("#onboard-skip").onclick = () => { haptic("Light"); finish(); };
      const micBtn = $("#onboard-mic");
      if (micBtn) micBtn.onclick = async () => {
        haptic("Medium");
        micBtn.disabled = true;
        const r = await requestMic();
        micBtn.disabled = false;
        const note = $("#onboard-mic-note");
        if (r === "granted") { if (note) note.textContent = "마이크를 쓸 수 있어요. 시작하기를 눌러 주세요."; micBtn.hidden = true; }
        else if (r === "denied") { if (note) note.textContent = "권한이 거절되었습니다. 설정에서 허용하거나, 나중에 말하기를 누를 때 다시 물을게요."; }
        else { if (note) note.textContent = "이 환경에서는 지금 권한을 묻지 못해요. 말하기를 누를 때 허용해 주세요."; }
      };
      $("#onboard-scroller").onscroll = () => {
        clearTimeout(showOnboard._st);
        showOnboard._st = setTimeout(() => {
          const i = currentCard();
          updateDots(i);
          const last = i === $$(".onboard-card").length - 1;
          $("#onboard-next").textContent = last ? "시작하기" : "다음";
          $("#onboard-next").dataset.last = last ? "1" : "0";
          $("#onboard-back").hidden = i === 0;
          const mic = $("#onboard-mic"); if (mic) mic.hidden = !last;
        }, 60);
      };
      $$(".onboard-dots button").forEach((b) => { b.onclick = () => goToCard(Number(b.dataset.i)); });
    });
  }

  async function boot() {
    const play = shouldPlayIntro();
    const board = shouldShowOnboard();
    if (!play && !board) { endShell(); return; }
    if (play) await playIntro();
    else { const intro = $("#intro"); if (intro) { intro.hidden = true; intro.classList.add("is-done"); } markIntroPlayed(); }
    if (shouldShowOnboard()) await showOnboard();
    endShell();
  }

  async function openOnboard() {
    document.documentElement.classList.add("shell-pending");
    document.body.classList.add("booting");
    const el = $("#onboard");
    if (el) { el.classList.remove("is-leaving"); el.hidden = false; }
    await showOnboard();
    endShell();
  }

  window.DDShell = { boot, openOnboard, haptic, greeting, shouldPlayIntro, isOnboarded };
})();
