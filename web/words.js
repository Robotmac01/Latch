// Her screen in five languages. {F} is the person who says yes.
export const LANGS = { en: "English", pcm: "Pidgin", yo: "Yorùbá", ig: "Igbo", ha: "Hausa" };
const T = {
  en: ["What do you want to pay for?", "How much, in dollars?", "Ask {F}", "Asked {F}. Wait for a yes.", "Do not pay anyone another way.", "Pay now. It locks after one payment.", "Lock it now", "Is someone on the phone telling you to pay?", "Yes", "No", "Locked", "Open", "Big text", "Read it to me", "Regular bills", "Say it", "Listening", "Turn the card over", "The numbers show after {F} says yes.", "Never read these to anyone on the phone.", "Copy the number", "Copied"],
  pcm: ["Wetin you wan pay for?", "How much, for dollars?", "Ask {F}", "We don ask {F}. Wait make e talk yes.", "No pay anybody another way.", "Pay now. E go lock after one payment.", "Lock am now", "Somebody dey phone dey tell you make you pay?", "Yes", "No", "E don lock", "E don open", "Big text", "Read am for me", "Bills wey dey come every month", "Talk am", "I dey hear you", "Turn the card", "The numbers go show after {F} talk yes.", "No read am give anybody for phone.", "Copy the number", "We don copy am"],
  yo: ["Kí ni ẹ fẹ́ sanwó fún?", "Èló ni, ní dọ́là?", "Béèrè lọ́wọ́ {F}", "A ti béèrè lọ́wọ́ {F}. Ẹ dúró de bẹ́ẹ̀ni.", "Ẹ má san owó fún ẹnikẹ́ni ní ọ̀nà mìíràn.", "Ẹ sanwó báyìí. Yóò tì lẹ́yìn ìsanwó kan.", "Tì í báyìí", "Ṣé ẹnìkan wà lórí fóònù tó ń sọ pé kí ẹ sanwó?", "Bẹ́ẹ̀ni", "Rárá", "Ó ti tì", "Ó ti ṣí", "Lẹ́tà ńlá", "Kà á fún mi", "Owó oṣooṣù", "Sọ ọ́", "Mo ń gbọ́", "Yí káàdì padà", "Nọ́ńbà máa hàn lẹ́yìn tí {F} bá sọ bẹ́ẹ̀ni.", "Ẹ má kà á fún ẹnikẹ́ni lórí fóònù.", "Da nọ́ńbà kọ", "A ti dà á kọ"],
  ig: ["Gịnị ka ị chọrọ ịkwụ ụgwọ ya?", "Ego ole, na dollar?", "Jụọ {F}", "Anyị ajụọla {F}. Chere ka o kwuo ee.", "Akwụla onye ọ bụla ụgwọ n'ụzọ ọzọ.", "Kwụọ ụgwọ ugbu a. Ọ ga-akpọchi mgbe i kwụchara otu ugboro.", "Kpọchie ya ugbu a", "Ọ nwere onye nọ na ekwentị na-agwa gị ka ị kwụọ ụgwọ?", "Ee", "Mba", "Akpọchiri ya", "Emeghere ya", "Mkpụrụedemede ukwu", "Gụọ ya nye m", "Ụgwọ kwa ọnwa", "Kwuo ya", "Ana m ege ntị", "Tụgharịa kaadị", "Nọmba ga-apụta mgbe {F} kwuru ee.", "Agụla ya nye onye ọ bụla na ekwentị.", "Detuo nọmba", "Edetuola ya"],
  ha: ["Me za a biya?", "Nawa ne, a dala?", "Tambayi {F}", "An tambayi {F}. A jira amsar eh.", "Kada a biya kowa ta wata hanya.", "A biya yanzu. Zai kulle bayan biya ɗaya.", "Kulle shi yanzu", "Akwai wani a waya yana cewa a biya?", "Eh", "A'a", "A kulle yake", "A buɗe yake", "Manyan haruffa", "Karanta mini", "Biyan kowane wata", "Faɗa", "Ina sauraro", "Juya katin", "Lambobin za su bayyana bayan an ce eh.", "Kada a karanta wa kowa a waya.", "Kwafi lambar", "An kwafa"]
};
const K = ["what", "much", "ask", "asked", "other", "open", "lock", "phone", "yes", "no", "sLocked", "sOpen", "big", "read", "bills", "tell", "hear", "turn", "after", "guard", "copy", "copied"];
export const say = (lang, F) => Object.fromEntries(K.map((k, i) => [k, (T[lang] || T.en)[i].replace("{F}", F)]));

// Reads with a voice the phone already has. Says so when there is none, instead of reading with the wrong one.
export function speak(text, lang) {
  const s = window.speechSynthesis; if (!s) return "This phone cannot read aloud.";
  const all = s.getVoices(), en = lang === "en" || lang === "pcm", want = en ? "en" : lang;
  const v = all.find(x => x.lang.replace("_", "-").toLowerCase() === "en-ng" && en) || all.find(x => x.lang.toLowerCase().startsWith(want));
  if (!v && (!en || all.length)) return `This phone has no ${LANGS[lang]} voice.`;
  s.cancel(); const u = new SpeechSynthesisUtterance(text); if (v) u.voice = v; u.lang = v?.lang || "en"; u.rate = .85; s.speak(u);
}
