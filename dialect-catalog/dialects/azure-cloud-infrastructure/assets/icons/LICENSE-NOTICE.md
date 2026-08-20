# Icon source and license

These 28 SVGs are a curated subset of Microsoft's official **Azure Public Service Icons**
release, version **V24**, copied unmodified (only renamed to short slugs matching this
dialect's own `known-azure-products.json` registry — file content untouched) from a licensed
copy the designer provided directly (`Azure_Public_Service_Icons_V24/`).

Microsoft's own icon terms (quoted directly, confirmed by the designer 2026-08-20):

> Microsoft permits the use of these icons in architectural diagrams, training materials, or
> documentation. You can copy, distribute, and display the icons only for the permitted use
> unless granted explicit permission by Microsoft.

This dialect's own use — embedding icons inside generated architecture-diagram SVGs — is
exactly the permitted "architectural diagrams" use case. The original pack's own
`Azure_Icons_FAQ.pdf` and `Microsoft_Terms_of_Use.pdf` are the authoritative source for the
full terms; not copied into this repo (not needed at runtime, and keeping only the SVGs this
dialect actually references avoids redistributing the full ~700-icon/2.3MB pack for a ~30-icon
need — see `known-azure-products.json`'s own header comment on why this is a curated subset,
not a general Azure icon catalog).

**Extending the curated set**: copy the wanted SVG from a licensed copy of the pack into this
directory (slug-named, matching the filename convention every other icon here uses), add a
matching entry to `../known-azure-products.json`, then run `npm run build:azure-icons` from
`dialect-catalog/` to regenerate `src/icons.generated.ts`.
