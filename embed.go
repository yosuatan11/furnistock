package furnistock

import "embed"

//go:embed all:web/dist
var WebDist embed.FS

//go:embed docs/USER_MANUAL_FURNISTOCK.pdf
var OwnerManualPDF []byte
