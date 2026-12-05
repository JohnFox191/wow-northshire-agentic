#!/usr/bin/env python3
"""orca_mail_read.py — read the orchestration queue WITHOUT damaging it.

Why this file exists (Round 1 post-mortem, register fault 17 and its two recurrences):
`orchestration check` MARKS MESSAGES READ as a side effect of returning them. Three times this round I
ran that command through a compact one-liner that printed a count, or a truncated subject, or a sliced
body — and each time the act of inspecting the queue destroyed content in it:

  * `| python3 -c "...len(messages)"`      -> printed "unread: 1", body gone forever.
  * `| ... print(subject[:120])`           -> printed a headline, body gone (this one AFTER I had
                                             written the rule telling people not to do it).
  * `| ... print(body[:2200])`             -> printed most of a message and lost its last paragraph,
                                             which was a finding; recovery needed the sender's
                                             terminal tail and an uncomfortable re-ask.

So the rule is structural, not exhortatory: this is the ONLY approved way to drain the queue, it prints
EVERY field of EVERY message with no truncation, and if a body looks long it prints all of it. A slice
is the worst option because it reads like a complete read.

Usage:  python3 tools/orca_mail_read.py [--run RUN --terminal TERM]
Exit:   0 always (an empty queue is a normal, informative result).
"""
import json
import subprocess
import sys

FLAG_CLI = "orca-ide"


def main() -> int:
    args = sys.argv[1:]
    cmd = [FLAG_CLI, "orchestration", "check", "--json"]
    cmd += args  # pass through --run / --terminal exactly as given
    try:
        raw = subprocess.run(cmd, capture_output=True, text=True, check=True).stdout
        data = json.loads(raw)
    except subprocess.CalledProcessError as e:
        print("ORCA_ERROR:", (e.stdout or "") + (e.stderr or ""))
        return 1
    except json.JSONDecodeError:
        print("NON_JSON_OUTPUT (first 2000 chars, deliberately uncut for one hop):")
        print(raw[:2000])
        return 1

    msgs = (data.get("result") or {}).get("messages") or []
    print(f"messages returned: {len(msgs)}  (NOTE: this call marked them READ)")
    for m in msgs:
        print("=" * 78)
        for k in sorted(m.keys()):
            v = m[k]
            if k == "body":
                print(f"BODY ({len(str(v))} chars, printed in full — no slice):")
                print(v)
            else:
                print(f"{k}: {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
