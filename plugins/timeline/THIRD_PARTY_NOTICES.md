# Third-party notices

The `timeline` mod adapts code and prose from the following work.

## DeepSeek Harness: Timeline

- Source: DeepSeek Harness, <https://github.com/deepseek-ai/deepseek-harness>, package
  `packages/experimental/timeline`, version 0.2.3-alpha.2.
- Licence: MIT. The repository's root licence and the package's own licence carry different
  copyright lines; both are reproduced below.
- Adapted from the package's `src/` folder:
  - `src/tasks.ts`: batch patching of tasks, task history, and the measure of progress and
    derived status with its shares per status (in `hooks/model/tasks.ts`).
  - `src/tools.ts`: the behaviour of the tree, tasks, pull and read tools and the wording of
    their descriptions (in `hooks/model/tools.ts` and `hooks/model/specs.ts`).
  - `src/receipts.ts`: the change summary of a task update (in `hooks/model/summary.ts`).
  - `src/guidance.ts`: the standing instructions and the state attached at the start of a turn
    (in `hooks/model/guidance.ts`).
  - `src/reminders.ts`: counting the model's requests for the progress reminder (in
    `hooks/model/guidance.ts` and `hooks/session/guide.ts`).

```
MIT License

Copyright (c) 2026 DeepSeek
Copyright (c) 2026 Magolor

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
