# Auditing a Weave calculation

The main claim is an equality of two typed terms, relative to an explicit signature and a list of assumptions. A certificate can also witness inequality. A drawing, an animation, a model response and an imported history label carry no proof authority.

## Five-minute audit

From this source tree use Node.js 22 or later. The Windows bundle includes its own Node runtime. In the extracted Windows folder substitute `App\node.exe App\verify.cjs` for `node verify.cjs`.

```sh
node verify.cjs certificates/naturality.json --against certificates/naturality-end.json
node verify.cjs certificates/ribbon.json --step 1
node verify.cjs certificates/two-positive.json
node verify.cjs certificates/assumed.json --against certificates/map.json
node verify.cjs certificates/assumed.json --against certificates/map-revised.json
node verify.cjs certificates/countermodel.json --against certificates/map-revised.json
```

The fifth command intentionally exits 2. A successful standalone check returns 0. Invalid data or a rejected derivation returns 1. A valid statement whose end or assumptions fail to match the supplied mathematical graph returns 2. Read the JSON fields in addition to the exit code.

- **valid** means the checker recomputed the stated result. Both a proof and a counterexample can be valid.
- **status** is `equal`, `disproved` or `unknown`. Failed search gives no negative result.
- **scope** is `free` for the structural laws of the declared category, `conditional` for an equality using named assumptions, or `presentation` for a finite model satisfying the entire listed presentation.
- With `--against`, **atStart** and **atEnd** compare the live term with the endpoints up to the implemented interchange procedure. **current** also requires compatible signatures, category options and relevant equations. The end test uses the second term. A valid imported statement can be historical.
- An inequality in the free theory can disappear in a quotient. Against a board with user equations, a free separation always reports `freeOnly: true` and `current: false`. A matching endpoint alone is insufficient. Use **Check with current equations** to seek a witness for the presentation.

For an interactive version, open `certificates/square.json`, press **R** and open `certificates/map.json`. Compare again with **R** and choose **Check with current equations**. Repeat with `certificates/map-revised.json`. Both right-hand drawings show p. The first theory assumes p² = p. The second assumes p³ = p under the same rule ID. Mapping p to 2 in the field of three elements satisfies the second equation and sends p² to 1. Open `certificates/assumed.json` on the revised drawing to see why the old certificate no longer applies.

## Inspect a single inference

Open an equality certificate in Weave. Select a numbered step under **Inspect a step**. Use the arrows to navigate the chain. The small diagrams, when available, are fresh drawings of the checked local terms. The surrounding strands and unchanged prefix and suffix show where the law acts. Expand **Full intermediate terms** for the entire composite. A missing thumbnail has no effect on validity.

The same request is available through `Kernel.explain(proof, n)`, the CLI flag `--step N`, and the optional `step` input to MCP `check_proof`. Steps are numbered from one. Every call rechecks the **entire** derivation. An invalid final term prevents disclosure of any step as a checked inference.

- `detail.before` and `detail.after` are the full terms carried into and out of this inference. A local step also gives `detail.local.before` and `detail.local.after` in the actual direction of use.
- `detail.context` contains the prefix, the left and right tensor words beside the law, its zero-based offset, and the suffix. If interchange exposes the context, `detail.reordered` gives that version of the incoming term. If the last carried term still needs interchange, `detail.conclusion` gives the stated endpoint.
- Whole-term checks have no local context. A separation or countermodel has no equality steps.

## What to inspect

1. **kernel.js** has no imports, rendering or filesystem access. Read `check`, then `signature`, `run`, `instantiate`, `embed`, `schedule`, `decide` and `checkModel`. Each accepted local step is reconstructed from its law and context. The file can be copied alongside **verify.cjs** to check abstract statements alone.
2. **verification.js** is an additional trust boundary for relating a statement to an actual drawing. It reconstructs the term from ordered incidence data, validates the chosen source placements and compares the recorded equations. It uses no coordinates. Include this file for `--against`.
3. **rules.js**, **structures.js**, **duals.js**, **theory.js** and **cuts.js** suggest steps, compute positions and reconnect the graph. They must supply evidence the checker accepts. A faulty suggestion should fail here or in the independent check.
4. **journal.js** binds before and after graphs, provenance, direction and result at commit time. Undo reverses checked steps. **recording.js** reconstructs evidence on import. Construction and exploratory changes break a calculation. Geometry moves can be skipped only while the represented term stays fixed.
5. **geometry.js** checks the illustration separately. Sampling can miss a near collision. A certificate makes a claim about the term, without certifying the entire continuous path swept out by the pixels.

This is a small, inspectable JavaScript implementation. It relies on its code, the runtime and the mathematical results below. It has no formal metatheory or proof-assistant certification. It requires no DisCoPy installation, provider API or network.

## Terms and context

Read from the top boundary down. Objects are literal IDs. An ordered list denotes a tensor word and the empty list denotes I. Strict associativity, units and identity strands are implicit. A term has exactly `inputs`, `steps`, `outputs`. Steps have one of two forms.

```json
{"inputs":["A","B"],"steps":[{"at":0,"generator":"f"},{"at":1,"generator":"g"},{"at":0,"sign":1}],"outputs":["Bp","Ap"]}
```

At each step, the zero-based cut `at` addresses the current ordered frontier. A generator consumes its exact ordered domain and replaces it with its codomain. A sign swaps adjacent types. Positive means left over right. Negative on A,B denotes β(B,A)⁻¹. An arity-zero operation requires an explicit cut, even when the objects on the two sides look alike.

A `weave-proof/1` contains the signature, assumptions, start, steps and end. A local step has a typed prefix, a contiguous tensor offset, a law instance, a Boolean reverse flag and a suffix. The checker constructs both local words, inserts each into that same context, and checks that the current term and the reconstructed start agree by interchange. It carries the reconstructed result into the next step. A whole-term comparison uses a rule and a result checked directly. The final term must agree with the claimed end. An unused assumption rejects the certificate. The Artin label requires a comparison that used the braid action. An interchange-only match has its own label.

For a wave of several turns, the proof builder may emit an independent source to the right first to expose a neighboring cup and cap. It subtracts the widths of earlier sources still to be inserted on the left. This changes execution order only. The stored tensor row, the two ordered boundaries and the kernel's interchange check remain in force. A different starting word or a skipped strand fails the same local check.

Interchange swaps two adjacent steps only across disjoint tensor blocks. Offsets are shifted by the difference between the inserted output and input widths. A source can move up along the exterior of a block. It cannot cross through a bundle of outputs. Matching normal words justify equality. A difference here alone leaves the question open.

## Structural laws

| Law | Checked fragment |
| --- | --- |
| Naturality | β after f ⊗ g agrees with g ⊗ f after β, with the corresponding types on each side. Either sign, one or two unary factors, or a nonempty block map passing one identity strand. |
| Inverse and braid relations | Adjacent opposite signs on the same pair cancel. Uniform-sign three-strand Yang–Baxter. More general braid words can be compared by the Artin action. |
| Rigid turns | Write A[k] for k right iterations if k is positive or −k left iterations if negative. A[0] = A. Evaluation has input A[k] ⊗ A[k+1]. Coevaluation produces A[k+1] ⊗ A[k]. Both matching snake identities are checked. No identification of left and right duals or of A with A[2] is made. Continuing a rotation across a second leg constructs an explicit signed braid between the structural turns. It never supplies a pivotal or twist equation. |
| Braided dagger | Identity on objects, involutive, strict monoidal and contravariant. Reverse time and invert crossings. An ordinary adjoint references its original generator. A dagger construction changes the represented morphism in general. |
| Dagger of an axiom | With dagger enabled, apply either direction of the adjoint of a named equation. The checker reconstructs both adjoints directly from the original premise, in the same tensor and composition context. This remains a conditional result. |
| Pivotal | An explicitly selected monoidal natural isomorphism j from the identity to the double right dual. Check component inverses and unary j_B ∘ f = fᴿᴿ ∘ j_A. The derived map must refer to that exact f. |
| Balanced | Twist component inverses, naturality and θ_(A⊗B) = β(B,A) ∘ β(A,B) ∘ (θ_A ⊗ θ_B), with the corresponding inverse equation. Choosing a twist does not force a dagger. |
| Ribbon | The twist is compatible with duals. Slide a twist of the same direction across a structural evaluation or coevaluation. An ordinary effect drawn as a curve has no such law. |
| Unitary twist | A separate permitted choice with both dagger and twist. Only in that case does taking the adjoint of θ automatically yield θ⁻¹. |

The structure settings declare the ambient mathematical assumptions. Only the listed instances have implemented checkers. A ribbon category has an induced pivotal structure. Weave does not silently create an extra chosen j or equate it with another chosen component. No compatibility of the dagger with evaluation or j is inferred.

## Separating witnesses

For a braid word on n strands the Artin representation acts on a basis of the free group Fₙ. For adjacent current images (u,v), the positive step replaces them by (uvu⁻¹,u). The negative step gives (v,v⁻¹uv). Each concatenation cancels adjacent inverse letters. The action is faithful. For braid words decorated only with ordinary unary maps, naturality transports the ordered generator labels along each input strand. Equality requires the same decorations and the same braid. A differing permutation, label sequence or free-group image witnesses separation in this fragment.

Generator multiplicities can also separate ordinary terms of higher arity. Interpret all objects as the tensor unit and map ordinary generators to independent basis vectors of a commutative additive monoid. Crossings and structural cups and caps act by zero. The checker defers to explicit structural laws if additional constructed maps occur. A `weave-separation/1` stores the terms and invariant tag. The evidence is recomputed on every read.

For `weave-model/1` the target is the one-object strict symmetric category whose endomorphisms are residues modulo 2, 3, 5, 7 or 11. Tensor and composition both multiply. Crossings, turns, pivots and twists map to 1. Dagger and dualization act as identity on commuting scalars. Every ordinary generator needs exactly one assignment. Both sides of every declared equation must evaluate equally, while the target terms must differ. The graph binding checks for additional live equations too. A finite search for a valuation takes place outside the kernel. No separating assignment means unknown.

## Limits and checking changes

The kernel limits a frontier to 1,024 strands, each term to 2,048 operations, each proof to 256 steps, and the accumulated intermediate terms to 65,536 operations. The Artin evaluator has explicit work and word-length bounds. The CLI accepts up to 8 MiB per input. Reaching a limit leaves the comparison unresolved. The editor may impose tighter matching limits. There is no general decision algorithm here for arbitrary presentations, knotted closed diagrams, traces or arbitrary geometric isotopy.

```sh
node --test tests/kernel.test.cjs tests/structures.test.cjs
node tests/certificates.cjs
node tests/models.cjs
node tests/canvas.cjs
```

The first command includes forged certificates, an independent B₃ check on 1,365 short words, and tensor evaluations of 300 generated terms before and after interchange. The second regenerates and compares the public examples in memory. The last two use a browser and local stdio client. Mutate a sign, offset, assignment or equation to check which trust boundary rejects the change.

## Mathematical background

- Emil Artin, *Theory of Braids*, Annals of Mathematics 48 (1947), 101–126. Faithful braid action on a free group.
- André Joyal and Ross Street, *Braided Tensor Categories*, Advances in Mathematics 102 (1993), 20–78.
- Peter Selinger, [A survey of graphical languages for monoidal categories](https://arxiv.org/abs/0908.3347). Graphical conventions, autonomy, pivotal and dagger structures.
- Christian Kassel, *Quantum Groups*, Graduate Texts in Mathematics 155 (1995). Braided, balanced and ribbon categories.
