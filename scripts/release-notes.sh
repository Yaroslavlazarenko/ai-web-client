#!/bin/sh
# Print the section of CHANGELOG.md for one version, without its heading. Wrapped lines are
# joined, because GitHub shows every line break of a release description.
# Usage: scripts/release-notes.sh 1.1.0
awk -v version="$1" '
    function flush() { if (text != "") print text; text = "" }
    /^## / { flush(); inside = ($2 == version); next }
    !inside { next }
    /^[[:space:]]*$/ { flush(); if (started) blank = 1; next }
    {
        if (blank) { print ""; blank = 0 }
        started = 1
        if (text == "" || /^(- |#|\|)/) { flush(); text = $0 }
        else { sub(/^[[:space:]]+/, ""); text = text " " $0 }
    }
    END { flush() }
' "$(dirname "$0")/../CHANGELOG.md"
