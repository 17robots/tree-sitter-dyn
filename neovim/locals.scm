[
  (source_file)
  (block)
  (fn)
  (for_)
  (region_stmt)
  (in_stmt)
] @local.scope

(variable (identifier) @local.definition.var)
(extern_variable (identifier) @local.definition.var)
(const_variable (variable (identifier) @local.definition.var))
(fn_param (identifier) @local.definition.parameter)
(region_stmt name: (identifier) @local.definition.var)
(region_clause name: (identifier) @local.definition.var)

(identifier) @local.reference
