#!/bin/sh
# Static gate for pos-module-support (tech-spec 09 §2, D-23). Fails the build when:
#   1. a desk page lacks `metadata.permission` or the `require_member` gate;
#   2. module code references a module outside the allowed set;
#   3. a POST page under support-desk does not check context.csrf_request_valid.
set -eu

cd "$(dirname "$0")/.."
ROOT=modules/support/public
FAIL=0

# 1. Every desk page declares a permission and passes the membership gate.
if [ -d "$ROOT/views/pages/support-desk" ]; then
  for f in $(find "$ROOT/views/pages/support-desk" -name '*.liquid'); do
    case "$f" in
      */sign-in*.liquid|*/password*.liquid|*/password/*|*/invites/*|*/manifest.liquid|*/sw.liquid) continue ;;
    esac
    if ! grep -q 'permission:' "$f"; then
      echo "ci-static: $f has no metadata.permission"; FAIL=1
    fi
    if ! grep -q "modules/support/helpers/require_member" "$f"; then
      echo "ci-static: $f does not call modules/support/helpers/require_member"; FAIL=1
    fi
  done
fi

# 2. Module boundary: only these modules may be referenced from module code.
ALLOWED='support|core|user|common-styling|push_notifications|tests'
BAD=$(grep -rhoE "['\"]modules/[a-z_-]+/" "$ROOT" 2>/dev/null \
  | sed -E "s/['\"]modules\/([a-z_-]+)\//\1/" | sort -u | grep -vE "^($ALLOWED)$" || true)
if [ -n "$BAD" ]; then
  echo "ci-static: references to modules outside the allowed set: $BAD"; FAIL=1
fi

# 3. CSRF on every POST page under support-desk.
if [ -d "$ROOT/views/pages/support-desk" ]; then
  for f in $(grep -rlE '^method: post' "$ROOT/views/pages/support-desk" 2>/dev/null || true); do
    if ! grep -q 'csrf_request_valid' "$f"; then
      echo "ci-static: $f is a POST page without a context.csrf_request_valid check"; FAIL=1
    fi
  done
fi

# 3b. The customer portal: every page passes its gate or is a public account
#     page, every POST checks CSRF, and nothing in it reads through the desk's
#     queries, which are scoped for team members and return internal fields.
PORTAL_FILES=$(find "$ROOT" \( -path '*/portal/*' -o -path '*/pages/support/*' \) -name '*.liquid')
for f in $(find "$ROOT/views/pages/support" -name '*.liquid'); do
  case "$f" in
    */support/sign-in*.liquid|*/support/sign-up*.liquid|*/support/password*.liquid|*/support/password/*) ;;
    *) if ! grep -q "include 'modules/support/helpers/portal/require_customer'" "$f"; then
         echo "ci-static: $f does not include modules/support/helpers/portal/require_customer"; FAIL=1
       fi ;;
  esac
  if grep -q '^method: post' "$f" && ! grep -q 'csrf_request_valid' "$f"; then
    echo "ci-static: $f is a POST page without a context.csrf_request_valid check"; FAIL=1
  fi
done
DESK_READS=$(grep -nE "'modules/support/(queries/)?(tickets|messages|notes|attachments|ticket_events|participants)/" $PORTAL_FILES || true)
if [ -n "$DESK_READS" ]; then
  echo "ci-static: the customer portal reads through the desk's queries (use queries/portal):"; echo "$DESK_READS"; FAIL=1
fi

# 3c. `matches` answers null for a blank value, so a check written
#     `x == false` lets a blank id through, and a blank GraphQL filter then
#     matches every record.
BLANK_PASS=$(for f in $PORTAL_FILES $(find "$ROOT" -path '*/customer_groups/*.liquid'); do
  for v in $(grep -oE "assign [a-z_]+ = .*\| matches:" "$f" | awk '{print $2}'); do
    grep -nHE "\b$v == false" "$f" || true
  done
done)
if [ -n "$BLANK_PASS" ]; then
  echo "ci-static: a blank value passes this check (write != true):"; echo "$BLANK_PASS"; FAIL=1
fi

# 4. Hex colours only in --pos-support-* token definitions (08 §2, WL-1).
CSS="$ROOT/assets/style/pos-support.css"
if [ -f "$CSS" ]; then
  HEX=$(grep -nE '#[0-9a-fA-F]{3,8}\b' "$CSS" | grep -vE '^[0-9]+:\s*--pos-support-[a-z0-9-]+:' || true)
  if [ -n "$HEX" ]; then
    echo "ci-static: hex colours outside the semantic tokens in pos-support.css:"; echo "$HEX"; FAIL=1
  fi
fi

# 5. Layering: pages read data through lib/queries, not GraphQL; partials only
#    render (formatting helpers are fine). Channel partials are platformOS
#    WebSocket handlers that check access themselves, so they may query.
PAGE_GQL=$(grep -rlE '^\s*graphql [a-z_]+ = |\{%-? *graphql ' "$ROOT/views/pages" 2>/dev/null || true)
if [ -n "$PAGE_GQL" ]; then
  echo "ci-static: pages running GraphQL directly (use a lib/queries wrapper):"; echo "$PAGE_GQL"; FAIL=1
fi
PARTIAL_DATA=$(grep -rlE "function [a-z_]+ = 'modules/support/(queries|commands)/|^\s*graphql " "$ROOT/views/partials" 2>/dev/null | grep -v '/views/partials/channels/' || true)
if [ -n "$PARTIAL_DATA" ]; then
  echo "ci-static: partials calling queries, commands or GraphQL (pass the data in):"; echo "$PARTIAL_DATA"; FAIL=1
fi
# ...and the helpers partials call must not read or write data either, except
# these (CLAUDE.md "Layering"): member_roles (one memoised read per request),
# brand_shift (lazy colour cache, at most 10 entries), settings (memoised),
# branding and status_icons (built from settings), department_color/palette.
ALLOWED_HELPERS='member_roles|brand_shift|settings|branding|status_icons|department_color|department_palette|next_department_color'
for helper in $(grep -rhoE "'modules/support/helpers/[a-z_/]+'" "$ROOT/views/partials" 2>/dev/null | tr -d "'" | sed 's#modules/support/helpers/##' | sort -u); do
  case "$helper" in */*) continue ;; esac
  if echo "$helper" | grep -qxE "$ALLOWED_HELPERS"; then continue; fi
  file="$ROOT/lib/helpers/$helper.liquid"
  [ -f "$file" ] || continue
  if grep -qE "'modules/support/(queries|commands)/|^\s*graphql " "$file"; then
    echo "ci-static: helpers/$helper is called from a partial but reads or writes data"; FAIL=1
  fi
done

# 6. Every webhook (pages under api/) authenticates by its secret path segment.
for f in $(find "$ROOT/views/pages/api" -name '*.liquid' 2>/dev/null); do
  if ! grep -q 'context.params.secret' "$f"; then
    echo "ci-static: $f is a webhook that does not check context.params.secret"; FAIL=1
  fi
done

# 7. Translation keys exist; events, hooks and settings keys are documented.
if ! node ./tests/check-docs.mjs; then
  FAIL=1
fi

# 8. Output escaping (CX-65 F1): every {{ }} in views is escaped with
#    raw_escape_string (or is a known-safe value), so the desk is safe whatever
#    the host's escape_output_instead_of_sanitize setting is.
if ! node ./tests/check-escaping.mjs; then
  FAIL=1
fi

if [ "$FAIL" -ne 0 ]; then
  exit 1
fi
echo "ci-static: ok"
