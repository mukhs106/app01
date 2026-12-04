# Method amounts audit

Read-only. Nothing in `sources/` or the displayed method was changed for this audit. Phase 2 will act on it after a real cook test.

Every quantity, time or ratio written as free text in a method step, an authored version's method, or a swap's replacement or added step. Placeholders like `{chickpeas}` already scale (and since Phase 1 show their amount inline in the cook view), so they aren't listed. Doneness cues ("until golden") aren't amounts and aren't listed.

- **Scales now?** "No" means the words stay the same at any batch size. "In effect" means the phrase is relative to an ingredient that already scales.
- **Proposed class**: *fixed* (right at any batch size), *scales with batch* (should become a scaled amount), *judgment call* (by eye or by cue; the batch changes it, but not linearly).
- **Check**: every row is **not kitchen-checked**. The classes are proposals from reading the text, not from cooking.

Found with a pattern scan of the step text and classified by rules on the wording of the sentence each phrase sits in. The rules were spot-checked by reading the steps, and the top five were read in full. A row-by-row read is still worth doing before Phase 2. 184 occurrences: 78 fixed, 11 scales with batch, 95 judgment call.

## Top five to test first

1. **`chana-masala` s6, "about 250 ml" water** (row 9). This is the hero recipe. Since Phase 1 the cook view reads "Add 960 g chickpeas and about 250 ml water" at 8 portions, so scaled chickpeas sit next to water that doesn't scale. Proposed: scales with batch.
2. **`goat-curry` s5 and `gc-lamb` s5, "500 ml" hot water** (rows 66 and 120). This is the braising liquid for a 75 to 90 minute simmer. At 8 portions it may be too little and catch. At 2 portions the same water floods the pot. Proposed: scales with batch, plus a "top up if it catches" cue.
3. **`rozana-seed:kadhi-pakora` s3, "60 g" besan** (row 143). An ingredient weight that appears only in the step. The batter stays the same size while the kadhi doubles. Proposed: scales with batch (it may belong in the ingredient list).
4. **`cm-dried-chickpeas`, "a cup of the cooking liquid" then "about 250 ml of their cooking liquid"** (rows 81 and 75). The soak step keeps about 240 ml, then the method asks for about 250 ml. Neither grows with the batch. Proposed: both scale with batch, and the cook keeps a little more than the method uses.
5. **`chana-masala` s3, "10 to 12 minutes" to brown the onion** (row 5). At 8 portions the same wide pan holds twice the onion, and crowded onions steam before they brown. Proposed: judgment call. Lead with "deep golden" and treat the time as a guide.

## All occurrences

| # | Recipe or swap ID | Step | Exact text | Scales now? | Proposed class | Reason | Check |
|---|---|---|---|---|---|---|---|
| 1 | `chana-masala` | s1 | "1.5 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 2 | `chana-masala` | s1 | "about 15 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 3 | `chana-masala` | s1 | "5 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 4 | `chana-masala` | s2 | "about 30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 5 | `chana-masala` | s3 | "10 to 12 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 6 | `chana-masala` | s4 | "1 minute" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 7 | `chana-masala` | s5 | "30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 8 | `chana-masala` | s5 | "10 to 12 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 9 | `chana-masala` | s6 | "about 250 ml" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 10 | `chana-masala` | s6 | "10 to 15 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 11 | `chana-masala` | s6 | "a few chickpeas" | No | judgment call | Amount by eye ("a few chickpeas"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 12 | `chana-masala` | s7 | "a squeeze of {lemon}" | No | judgment call | Amount by eye ("a squeeze of {lemon}"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 13 | `chana-palak` | s1 | "1.5 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 14 | `chana-palak` | s1 | "about 15 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 15 | `chana-palak` | s1 | "5 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 16 | `chana-palak` | s2 | "about 30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 17 | `chana-palak` | s3 | "8 to 10 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 18 | `chana-palak` | s4 | "1 minute" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 19 | `chana-palak` | s5 | "8 to 10 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 20 | `chana-palak` | s6 | "a splash of water" | No | judgment call | Amount by eye ("a splash of water"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 21 | `chana-palak` | s6 | "5 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 22 | `chana-palak` | s6 | "a few against" | No | judgment call | Amount by eye ("a few against"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 23 | `chana-palak` | s7 | "a handful" | No | judgment call | Amount by eye ("a handful"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 24 | `chana-palak` | s7 | "about 2 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 25 | `chana-palak` | s8 | "a squeeze of {lemon}" | No | judgment call | Amount by eye ("a squeeze of {lemon}"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 26 | `paneer-bhurji` | s2 | "about 5 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 27 | `paneer-bhurji` | s3 | "4 to 5 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 28 | `paneer-bhurji` | s4 | "2 to 3 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 29 | `masoor-dal` | s2 | "20 to 25 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 30 | `masoor-dal` | s3 | "1.5 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 31 | `masoor-dal` | s3 | "about 15 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 32 | `masoor-dal` | s4 | "about 1 minute" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 33 | `paneer-butter-masala` | s1 | "15 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 34 | `paneer-butter-masala` | s2 | "6 to 8 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 35 | `paneer-butter-masala` | s3 | "1 minute" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 36 | `paneer-butter-masala` | s3 | "30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 37 | `paneer-butter-masala` | s4 | "about 10 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 38 | `paneer-butter-masala` | s5 | "about 60 ml of their water" | No | scales with batch | Blending liquid for an ingredient that scales: at 8 portions twice the nuts or seeds get the same water. | not kitchen-checked |
| 39 | `paneer-butter-masala` | s5 | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 40 | `paneer-butter-masala` | s6 | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 41 | `punjabi-kadhi` | s3 | "25 to 30 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 42 | `punjabi-kadhi` | s4 | "1.5 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 43 | `punjabi-kadhi` | s4 | "about 15 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 44 | `pav-bhaji` | s1 | "about 15 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 45 | `pav-bhaji` | s2 | "half the {butter}" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 46 | `pav-bhaji` | s2 | "5 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 47 | `pav-bhaji` | s2 | "3 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 48 | `pav-bhaji` | s3 | "8 to 10 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 49 | `pav-bhaji` | s4 | "a splash of water" | No | judgment call | Amount by eye ("a splash of water"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 50 | `pav-bhaji` | s4 | "10 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 51 | `pav-bhaji` | s5 | "a squeeze of {lemon}" | No | judgment call | Amount by eye ("a squeeze of {lemon}"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 52 | `pav-bhaji` | s6 | "the rest of the butter" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 53 | `aloo-paratha` | s1 | "a pinch of salt" | No | judgment call | Amount by eye ("a pinch of salt"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 54 | `aloo-paratha` | s1 | "20 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 55 | `aloo-paratha` | s2 | "the rest of the {salt}" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 56 | `aloo-paratha` | s3 | "10 cm" | No | fixed | A size or temperature, not an amount: it shouldn't change with the batch. | not kitchen-checked |
| 57 | `aloo-paratha` | s3 | "about 16 cm" | No | fixed | A size or temperature, not an amount: it shouldn't change with the batch. | not kitchen-checked |
| 58 | `aloo-paratha` | s4 | "about 1 minute" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 59 | `goat-curry` | s1 | "half the {garlic}" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 60 | `goat-curry` | s1 | "30 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 61 | `goat-curry` | s2 | "15 to 20 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 62 | `goat-curry` | s3 | "the rest of the garlic" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 63 | `goat-curry` | s3 | "1 minute" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 64 | `goat-curry` | s3 | "about 8 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 65 | `goat-curry` | s4 | "10 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 66 | `goat-curry` | s5 | "500 ml" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 67 | `goat-curry` | s5 | "75 to 90 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 68 | `goat-curry` | s5 | "about 25 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 69 | `goat-curry` | s6 | "1.5 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 70 | `masala-chai` | s1 | "2 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 71 | `masala-chai` | s2 | "1 minute" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 72 | `masala-chai` | s3 | "about 3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 73 | `cm-canned-tomatoes` | s5 (replaces) | "30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 74 | `cm-canned-tomatoes` | s5 (replaces) | "8 to 10 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 75 | `cm-dried-chickpeas` | s6 (replaces) | "about 250 ml of their cooking liquid" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 76 | `cm-dried-chickpeas` | s6 (replaces) | "10 to 15 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 77 | `cm-dried-chickpeas` | s6 (replaces) | "a few chickpeas" | No | judgment call | Amount by eye ("a few chickpeas"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 78 | `cm-dried-chickpeas` | cm-soak-step (added) | "8 to 12 hours" | No | fixed | Soaking or resting time doesn't depend on quantity. | not kitchen-checked |
| 79 | `cm-dried-chickpeas` | cm-soak-step (added) | "60 to 90 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 80 | `cm-dried-chickpeas` | cm-soak-step (added) | "about 35 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 81 | `cm-dried-chickpeas` | cm-soak-step (added) | "a cup of the cooking liquid" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 82 | `cm-ground-ginger` | s4 (replaces) | "30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 83 | `cm-paneer` | cm-paneer-step (added) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 84 | `cm-tofu` | cm-tofu-step (added) | "a little oil" | No | judgment call | Amount by eye ("a little oil"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 85 | `cm-tofu` | cm-tofu-step (added) | "about 6 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 86 | `cm-tofu` | cm-tofu-step (added) | "2 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 87 | `cm-spinach` | cm-spinach-step (added) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 88 | `cp-frozen-spinach` | s7 (replaces) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 89 | `cp-kale` | s7 (replaces) | "a splash of water" | No | judgment call | Amount by eye ("a splash of water"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 90 | `cp-kale` | s7 (replaces) | "6 to 8 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 91 | `cp-fresh-tomatoes` | s5 (replaces) | "5 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 92 | `cp-fresh-tomatoes` | s5 (replaces) | "10 to 12 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 93 | `cp-paneer` | cp-paneer-step (added) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 94 | `cp-peas` | cp-peas-step (added) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 95 | `cp-brown-rice` | s1 (replaces) | "2 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 96 | `cp-brown-rice` | s1 (replaces) | "about 40 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 97 | `cp-brown-rice` | s1 (replaces) | "10 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 98 | `pb-tofu` | s4 (replaces) | "5 to 6 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 99 | `pb-half-tofu` | s4 (replaces) | "3 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 100 | `pb-canned-tomatoes` | s3 (replaces) | "6 to 8 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 101 | `pb-peas` | pb-peas-step (added) | "2 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 102 | `md-moong` | s2 (replaces) | "25 to 30 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 103 | `md-spinach` | md-spinach-step (added) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 104 | `md-brown-rice` | s3 (replaces) | "2 times its volume of water" | In effect (ratio of a scaled amount) | fixed | A ratio to the rice already grows with the batch; the wording can stay. | not kitchen-checked |
| 105 | `md-brown-rice` | s3 (replaces) | "about 40 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 106 | `pbm-tofu` | s6 (replaces) | "3 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 107 | `pbm-tofu` | pbm-tofu-step (added) | "15 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 108 | `pbm-tofu` | pbm-tofu-step (added) | "a little oil" | No | judgment call | Amount by eye ("a little oil"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 109 | `pbm-tofu` | pbm-tofu-step (added) | "6 to 8 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 110 | `pbm-oat` | s7 (replaces) | "3 to 4 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 111 | `pbm-oil` | s2 (replaces) | "6 to 8 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 112 | `pbm-sunflower` | s5 (replaces) | "about 60 ml" | No | scales with batch | Blending liquid for an ingredient that scales: at 8 portions twice the nuts or seeds get the same water. | not kitchen-checked |
| 113 | `pbm-sunflower` | s5 (replaces) | "2 to 3 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 114 | `pbm-sunflower` | s5 (replaces) | "3 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 115 | `pbm-no-cashew` | s5 (replaces) | "enough to coat a spoon" | No | judgment call | Amount by eye ("enough to coat a spoon"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 116 | `pk-spinach` | pk-spinach-step (added) | "5 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 117 | `pv-oil` | s6 (replaces) | "the rest of the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 118 | `ap-oil` | s4 (replaces) | "about 1 minute" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 119 | `ap-peas` | s2 (replaces) | "the rest of the {salt}" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 120 | `gc-lamb` | s5 (replaces) | "500 ml" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 121 | `gc-lamb` | s5 (replaces) | "50 to 70 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 122 | `gc-lamb` | s5 (replaces) | "about 15 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 123 | `mc-oat` | s3 (replaces) | "about 1 minute" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 124 | `rozana-seed:rajma-masala` | s1 | "35 to 45 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 125 | `rozana-seed:rajma-masala` | s4 | "a cup of their cooking liquid" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 126 | `rozana-seed:rajma-masala` | s4 | "20 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 127 | `rozana-seed:rajma-masala` | s4 | "a few beans" | No | judgment call | Amount by eye ("a few beans"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 128 | `rozana-seed:rajma-masala` | s5 | "10 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 129 | `rozana-seed:paneer-bhurji` | s3 | "3 to 4 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 130 | `rozana-seed:baingan-bharta` | s1 | "15 to 20 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 131 | `rozana-seed:baingan-bharta` | s4 | "8 to 10 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 132 | `rozana-seed:bhindi-masala` | s2 | "half the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 133 | `rozana-seed:bhindi-masala` | s3 | "the rest of the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 134 | `rozana-seed:bhindi-masala` | s4 | "4 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 135 | `rozana-seed:bhindi-masala` | s4 | "2 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 136 | `rozana-seed:soya-chunk-curry` | s1 | "6 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 137 | `rozana-seed:soya-chunk-curry` | s4 | "150 ml" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 138 | `rozana-seed:soya-chunk-curry` | s4 | "10 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 139 | `rozana-seed:masoor-dal` | s1 | "15 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 140 | `rozana-seed:kadhi-pakora` | s2 | "20 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 141 | `rozana-seed:kadhi-pakora` | s2 | "enough to coat a spoon" | No | judgment call | Amount by eye ("enough to coat a spoon"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 142 | `rozana-seed:kadhi-pakora` | s3 | "half the onion" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 143 | `rozana-seed:kadhi-pakora` | s3 | "60 g" | No | scales with batch | An ingredient weight written into the step: it stays the same while the rest of the batch scales. | not kitchen-checked |
| 144 | `rozana-seed:kadhi-pakora` | s3 | "a splash of water" | No | judgment call | Amount by eye ("a splash of water"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 145 | `rozana-seed:kadhi-pakora` | s4 | "remaining onion" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 146 | `rozana-seed:kadhi-pakora` | s4 | "a little hot oil" | No | judgment call | Amount by eye ("a little hot oil"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 147 | `rozana-seed:vegetable-pulao` | s2 | "4 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 148 | `rozana-seed:vegetable-pulao` | s3 | "2 minutes" | No | judgment call | More rice takes longer to come back to the boil and absorb the water; check the grain, not just the clock. | not kitchen-checked |
| 149 | `rozana-seed:vegetable-pulao` | s4 | "12 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 150 | `rozana-seed:vegetable-pulao` | s4 | "10 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 151 | `rozana-seed:moong-dal-khichdi` | s1 | "30 seconds" | No | fixed | Spices and aromatics cook on contact with hot oil; batch size barely changes this. | not kitchen-checked |
| 152 | `rozana-seed:moong-dal-khichdi` | s3 | "20 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 153 | `rozana-seed:moong-dal-khichdi` | s3 | "a splash of hot" | No | judgment call | Amount by eye ("a splash of hot"); it suits any batch if the cue is clear, so check the cue, not a number. | not kitchen-checked |
| 154 | `rozana-seed:moong-dal-khichdi` | s4 | "5 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 155 | `rozana-seed:home-style-chicken-curry` | s2 | "12 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 156 | `rozana-seed:home-style-chicken-curry` | s3 | "5 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 157 | `rozana-seed:home-style-chicken-curry` | s5 | "25 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 158 | `rozana-seed:home-style-chicken-curry` | s6 | "10 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 159 | `rozana-seed:egg-curry` | s1 | "9 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 160 | `rozana-seed:egg-curry` | s3 | "8 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 161 | `rozana-seed:egg-curry` | s4 | "3 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 162 | `rozana-seed:aloo-matar` | s1 | "half the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 163 | `rozana-seed:aloo-matar` | s2 | "the rest of the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 164 | `rozana-seed:aloo-matar` | s4 | "100 ml" | No | scales with batch | Liquid for the pot: at 8 portions the same text gives half the sauce it needs. | not kitchen-checked |
| 165 | `rozana-seed:aloo-matar` | s4 | "8 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 166 | `rozana-seed:aloo-matar` | s4 | "5 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 167 | `rozana-seed:tandoori-roast-gobi` | s1 | "3 minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 168 | `rozana-seed:tandoori-roast-gobi` | s3 | "20 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 169 | `rozana-seed:tandoori-roast-gobi` | s3 | "220°C" | No | fixed | A size or temperature, not an amount: it shouldn't change with the batch. | not kitchen-checked |
| 170 | `rozana-seed:tandoori-roast-gobi` | s4 | "22 to 25 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 171 | `rozana-seed:kerala-coconut-stew` | s1 | "4 minutes" | No | judgment call | Browning slows when a pan is crowded; a bigger batch may need longer, so lead with the colour cue. | not kitchen-checked |
| 172 | `rozana-seed:kerala-coconut-stew` | s2 | "10 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 173 | `rozana-seed:kerala-coconut-stew` | s3 | "5 minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 174 | `rozana-seed:kerala-coconut-stew` | s4 | "5 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 175 | `rozana-demo:matar-paneer` | s2 | "the rest of the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 176 | `rozana-demo:matar-paneer` | s3 | "ten minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 177 | `rozana-demo:matar-paneer` | s4 | "two minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 178 | `rozana-demo:palak-paneer` | s1 | "one minute" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 179 | `rozana-demo:palak-paneer` | s4 | "five minutes" | No | judgment call | A fuller pot takes longer to come to heat and reduce; keep the cue, treat the time as a guide. | not kitchen-checked |
| 180 | `rozana-demo:palak-paneer` | s5 | "two minutes" | No | fixed | A short cooking time that doesn't depend on quantity. | not kitchen-checked |
| 181 | `rozana-demo:palak-paneer › version palak-tofu` | s1 | "half the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 182 | `rozana-demo:palak-paneer › version palak-tofu` | s3 | "the rest of the oil" | In effect (share of a scaled amount) | fixed | A share of an ingredient that already scales, so it stays right at any batch size. | not kitchen-checked |
| 183 | `rozana-demo:soft-roti` | s2 | "five minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
| 184 | `rozana-demo:soft-roti` | s2 | "20 minutes" | No | fixed | A soaking, resting, pressing or steeping time; it doesn't depend on quantity. | not kitchen-checked |
