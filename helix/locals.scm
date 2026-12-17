[
  (source_file)
  (block)
  (fn)
  (for_)
  (region_stmt)
  (in_stmt)
] @local.scope

(variable (identifier) @local.definition)
(extern_variable (identifier) @local.definition)
(const_variable (variable (identifier) @local.definition))
(fn_param (identifier) @local.definition)
(region_stmt name: (identifier) @local.definition)
(region_clause name: (identifier) @local.definition)

(identifier) @local.reference
