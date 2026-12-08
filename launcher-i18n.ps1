function Get-EariaText([string]$Hungarian, [string]$English) {
    if ($Language -eq 'hu') { return $Hungarian }
    return $English
}
