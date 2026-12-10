/* Village Empire — © 2026 Brakeco Games. All rights reserved.
   AI: moeilijkheidsgraden. Alle knoppen op één plek; pas hier aan om de AI makkelijker of moeilijker te maken.

   think       seconden tussen twee beslissingen (reactiesnelheid)
   sloppy      kans dat hij een stap uit de build order overslaat of iets minder handigs bouwt (0 = foutloos)
   sites       zoveel bouwplaatsen tegelijk
   army        zoveel soldaten voordat hij aanvalt
   attackAfter vroegste aanval (spelseconden)
   regroup     na een mislukte aanval: zoveel seconden wachten
   defendR     vijanden binnen deze afstand van zijn dorpshuis = aanval op hem → verdedigen
   bonus       productiebonus (verzamelen en werkplaatsen), 1 = gelijk aan de speler
   gold        extra startgoud
   mix         welke soldaten hij traint (in volgorde, herhaald)
   town        na zoveel spelseconden wordt hij Town (de AI doet geen dorpsopdrachten); dan komen de vuurwapens
   gunMix      de mix vanaf Town, zodra zijn buskruitketen draait (anders blijft hij bij mix) */
'use strict';
(function (VE) {
  VE.AI_LEVELS = {
    easy: { name: 'Easy', think: 6, sloppy: 0.3, sites: 1, army: 9, attackAfter: 1500, regroup: 300, defendR: 13, bonus: 1.0, gold: 0,
      mix: ['swordsman'], town: 2400, gunMix: ['swordsman', 'arquebusier', 'swordsman', 'cannon'] },
    normal: { name: 'Normal', think: 3, sloppy: 0.08, sites: 2, army: 6, attackAfter: 900, regroup: 180, defendR: 16, bonus: 1.0, gold: 60,
      mix: ['swordsman', 'swordsman', 'archer'], town: 1800, gunMix: ['swordsman', 'arquebusier', 'archer', 'swordsman', 'cannon'] },
    hard: { name: 'Hard', think: 1.5, sloppy: 0, sites: 3, army: 6, attackAfter: 600, regroup: 120, defendR: 18, bonus: 1.25, gold: 150,
      mix: ['swordsman', 'archer', 'swordsman', 'spearman'], town: 1200, gunMix: ['swordsman', 'arquebusier', 'spearman', 'cannon', 'arquebusier'] }
  };
  VE.AI_LEVEL_ORDER = ['easy', 'normal', 'hard'];

  /* welke soldaat traint de AI nu: uit gunMix als zijn buskruitketen er is (werkplaats af, voor het kanon ook
     een kopermijn), of als het wapen al klaarligt; anders uit de gewone mix */
  VE.aiNextUnit = function (g, pid, st, L) {
    const n = st.trained || 0, me = g.players[pid];
    if (me.rank >= 3 && L.gunMix) {
      const t = L.gunMix[n % L.gunMix.length], S = VE.SOLDIERS[t];
      if (!S.gun) return t;
      const has = ty => g.buildings.some(b => b.alive && b.built && b.owner === pid && b.type === ty);
      if (g.as(pid, () => g.avail(S.weapon)) > 0 || (has('powdermill') && has('weaponsmith') && (has('sulfurmine') || has('market')) && (S.weapon !== 'cannon' || has('coppermine') || has('market')))) return t;
    }
    return L.mix[n % L.mix.length];
  };
})(window.VE);
