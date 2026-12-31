/// <reference types="tree-sitter-cli/dsl" />

const PREC = {
  ASSIGN: 1,
  LOGICAL_OR: 2,
  LOGICAL_AND: 3,
  EQUALITY: 4,
  RELATIONAL: 5,
  BIT_OR: 6,
  BIT_XOR: 7,
  BIT_AND: 8,
  SHIFT: 9,
  ADD: 10,
  MUL: 11,
  PREFIX: 12,
  POSTFIX: 13,
};
const commaSep = (rule) =>
  optional(seq(rule, repeat(seq(",", rule)), optional(",")));
const commaSep1 = (rule) => seq(rule, repeat(seq(",", rule)));
module.exports = grammar({
  name: "dyn",
  extras: ($) => [/\s/, $.comment],
  word: ($) => $.identifier,
  // Words that cannot be names. The compiler also reserves union, which
  // declares nothing and so has no token here. Statement and declaration
  // keywords stay keywords too, so unfinished code such as `x := a +` does
  // not take the next line's `if` or `return` as a name. Member names (the
  // member set) may be any word, as in `set.continue` or `case: u8`.
  reserved: {
    global: (_) => [
      "if",
      "else",
      "for",
      "in",
      "return",
      "fail",
      "try",
      "catch",
      "defer",
      "errdefer",
      "break",
      "continue",
      "yield",
      "case",
      "fn",
      "struct",
      "enum",
      "const",
      "use",
      "pub",
      "extern",
      "export",
      "thread_local",
      "packed",
      "nocopy",
      "u8x16",
      "i8x16",
      "u16x8",
      "i16x8",
      "u32x4",
      "i32x4",
      "u64x2",
      "i64x2",
      "f32x4",
      "f64x2",
    ],
    member: (_) => [],
  },
  // Pure choices would appear in every tree only as wrapper nodes. Inlining
  // them removes about a third of all nodes without changing what parses.
  // primary stays: it marks identifiers used as values.
  inline: ($) => [$.expression, $.literal, $.statement, $._type_body],
  conflicts: ($) => [
    [$.defer, $.primary],
    [$.errdefer, $.primary],
    [$.block, $.primary],
    [$.case_arm, $.primary],
    [$.block, $.struct_literal],
    [$.field_type, $.primary],
    [$.field_type, $.primary, $.struct_literal],
    [$.primary, $.struct_literal],
    [$.array_type, $.array_literal],
    [$.fn_type],
    [$.fallible_type, $.fn_type],
    [$.fn_literal, $.fn_type],
    [$.type_qualifier, $.fn_type_parameter],
    [$.region_clause, $.fn_type],
    [$.region_stmt, $.region_config],
    [$.variable, $.binary],
    [$.assignment, $.binary],
    [$.block, $.binary],
    [$.block, $.value_block],
    [$.if_, $.value_block],
    [$.case_, $.case_expr],
    [$.case_arm, $.case_expr_arm],
    [$.case_arm, $.case_expr_arm, $.primary],
    [$.block, $.case_expr_arm],
    [$.case_expr_arm, $.primary],
  ],
  rules: {
    source_file: ($) =>
      seq(
        optional($.shebang),
        repeat(choice($.file_directive, $.meta_attribute, $.declaration)),
      ),
    shebang: (_) => token(seq("#!", /[^\n]*/)),
    file_directive: ($) =>
      seq(token("#file"), "(", commaSep1($.file_option), ")"),
    file_option: ($) =>
      choice(
        token("raw"),
        token("no_race_check"),
        seq(token("link"), "(", field("library", $.string_), ")"),
        seq(token("target"), "(", commaSep1($.target_condition), ")"),
      ),
    target_directive: ($) =>
      seq(token("#target"), "(", commaSep1($.target_condition), ")"),
    target_condition: ($) => seq($.identifier, ":", choice($.identifier, $.number_)),
    declaration: ($) =>
      choice(
        $.use,
        $.static_assert,
        seq(
          optional(token("pub")),
          optional($.align_attribute),
          choice(
            $.const_variable,
            $.thread_local_variable,
            $.struct,
            $.enum,
            $.fn,
            $.export_fn,
            $.extern_fn,
            $.extern_variable,
            $.type_alias,
            $.variable,
          ),
        ),
      ),
    align_attribute: ($) => seq(token("align"), "(", $.expression, ")"),
    // One module per use.
    use: ($) => seq(token("use"), $.import),
    import: ($) =>
      seq(optional(field("alias", $.identifier)), field("path", $.string_)),
    variable: ($) =>
      prec(
        PREC.EQUALITY,
        seq(
          $.identifier,
          choice(
            $.type_qualifier,
            seq(":", $.type, "=", $.expression),
            seq(":=", $.expression),
          ),
        ),
      ),
    const_variable: ($) => seq(token("const"), $.variable),
    thread_local_variable: ($) => seq(token("thread_local"), $.variable),
    meta_attribute: ($) =>
      seq(token("#meta"), "(", commaSep1($.expression), ")"),
    type_alias: ($) =>
      prec.right(
        seq(
          token("type"),
          $.identifier,
          "=",
          $.type,
          optional($.meta_attribute),
        ),
      ),
    struct: ($) =>
      seq(
        optional(
          choice(
            seq(token("nocopy"), optional(token("packed"))),
            seq(token("packed"), optional(token("nocopy"))),
          ),
        ),
        choice(token("struct"), token("union")),
        $.identifier,
        optional(seq("<", commaSep1($.type_parameter), ">")),
        optional($.meta_attribute),
        "{",
        commaSep($.struct_member),
        "}",
      ),
    type_parameter: ($) =>
      seq(
        $.identifier,
        optional(seq(":", $.type_constraint)),
        optional($.meta_attribute),
        optional(seq("=", $.type)),
      ),
    type_constraint: ($) =>
      prec.left(
        choice(
          $.type_constraint_and,
          seq($.type_constraint, "|", $.type_constraint_and),
        ),
      ),
    type_constraint_and: ($) =>
      prec.left(
        choice(
          $.type_constraint_atom,
          seq($.type_constraint_and, "&", $.type_constraint_atom),
        ),
      ),
    type_constraint_atom: ($) =>
      choice(
        token("struct"),
        token("enum"),
        seq(token("#has_meta"), "(", $.type, ")"),
        $._type_body,
      ),
    struct_member: ($) =>
      seq(
        reserved("member", $.identifier),
        repeat(seq(",", reserved("member", $.identifier))),
        $.type_qualifier,
        optional($.meta_attribute),
        optional(seq("=", field("default", $.expression))),
      ),
    enum: ($) =>
      seq(
        optional(token("nocopy")),
        token("enum"),
        optional(seq("(", choice($.primitive, $.field_type), ")")),
        $.identifier,
        optional(seq("<", commaSep1($.type_parameter), ">")),
        optional($.meta_attribute),
        "{",
        commaSep($.enum_member),
        "}",
      ),
    enum_member: ($) =>
      seq(reserved("member", $.identifier), optional(seq("(", $.type, ")")), optional(seq("=", field("value", $.expression)))),
    fn: ($) =>
      seq(
        token("fn"),
        field("name", $.identifier),
        optional(seq("<", commaSep1($.type_parameter), ">")),
        "(",
        commaSep(choice($.fn_param, $.variadic_param)),
        ")",
        optional(choice($.fallible_type, $.type)),
        optional($.region_clause),
        optional($.meta_attribute),
        $.block,
      ),
    region_clause: ($) =>
      seq(token("in"), token("region"), optional(field("name", $.identifier))),
    // export fn local "symbol"(...): a Dyn function under an exact linker symbol.
    export_fn: ($) =>
      seq(
        token("export"),
        token("fn"),
        field("name", $.identifier),
        field("link_name", $.string_),
        "(",
        commaSep($.fn_param),
        ")",
        optional($.type),
        optional($.meta_attribute),
        $.block,
      ),
    extern_fn: ($) =>
      prec.right(
        seq(
          token("extern"),
          token("fn"),
          field("name", $.identifier),
          optional(field("link_name", $.string_)),
          "(",
          choice(
            seq(commaSep1($.fn_param), optional(seq(",", optional($.variadic)))),
            optional($.variadic),
          ),
          ")",
          // The return type and #meta start on the same line as the ")".
          optional(seq(token.immediate(/[ \t]+/), $.type)),
          optional(seq(token.immediate(/[ \t]+/), $.meta_attribute)),
        ),
      ),
    extern_variable: ($) =>
      seq(
        token("extern"),
        field("name", $.identifier),
        optional(field("link_name", $.string_)),
        $.type_qualifier,
      ),
    fn_param: ($) =>
      seq($.identifier, repeat(seq(",", $.identifier)), $.type_qualifier, optional($.meta_attribute)),
    variadic_param: ($) =>
      seq(field("name", $.identifier), ":", $.variadic, field("type", $.type)),
    variadic: (_) => "...",
    block: ($) => seq("{", repeat(choice($.statement)), "}"),
    statement: ($) =>
      choice(
        $.return_,
        $.fail_,
        $.yield_,
        $.continue_,
        $.break_,
        $.variable,
        $.const_variable,
        $.if_,
        $.case_,
        $.for_,
        $.region_stmt,
        $.in_stmt,
        $.defer,
        $.errdefer,
        prec(PREC.EQUALITY, $.try_),
        prec(PREC.EQUALITY, $.catch_),
        $.call,
        $.assignment,
        $.panic,
        $.static_assert,
        $.clear,
        $.push,
        $.delete,
        $.remove,
        $.reserve,
        $.set,
        $.asm,
        $.volatile_store,
        $.type_alias,
        prec.dynamic(-10, $.block),
      ),
    region_stmt: ($) =>
      seq(
        token("region"),
        optional(
          choice(
            field("name", $.identifier),
            field("buffer", $.region_buffer),
          ),
        ),
        optional(
          seq(
            "(",
            commaSep(choice($.region_option, $.expression)),
            ")",
          ),
        ),
        $.block,
      ),
    region_buffer: ($) =>
      seq(
        $.identifier,
        "[",
        choice(
          $.expression,
          "..",
          seq("..", $.expression),
          seq($.expression, ".."),
          seq($.expression, "..", $.expression),
        ),
        "]",
      ),
    region_option: ($) => seq(field("name", $.identifier), ":", $.expression),
    region_config: ($) =>
      seq(token("region"), "(", commaSep1($.region_option), ")"),
    in_stmt: ($) => prec.dynamic(10, seq(token("in"), $.expression, $.block)),
    return_: ($) => prec.right(PREC.EQUALITY, seq(token("return"), optional($.expression))),
    fail_: ($) => prec.right(PREC.EQUALITY, seq(token("fail"), optional($.expression))),
    yield_: ($) => prec.right(PREC.EQUALITY, seq(token("yield"), $.expression)),
    continue_: ($) => prec.right(seq(token("continue"), optional(field("label", $.identifier)))),
    break_: ($) =>
      prec.right(seq(token("break"), optional(field("label", $.identifier)))),
    if_: ($) => seq(choice(token("if"), token("#if")), $.expression, $.block, optional($.else_)),
    else_: ($) => seq(token("else"), choice($.if_, $.block)),
    case_: ($) =>
      seq(choice(token("case"), token("#case")), $.expression, "{", repeat($.case_arm), "}"),
    case_arm: ($) =>
      choice(
        seq($.type_pattern, repeat(seq(",", $.type)), "=>", $.statement),
        seq(
          choice(
            seq("_", optional(seq("(", commaSep1(choice($.expression, $.pointer_binding)), ")"))),
            seq($.case_pattern, repeat(seq(",", $.case_pattern))),
          ),
          "=>",
          $.statement,
        ),
      ),
    case_pattern: ($) => choice($.range, $.expression),
    // Only spellings that cannot be values; a named type such as Point(p) parses
    // as a case_pattern, which the compiler resolves to a type.
    type_pattern: ($) =>
      prec(1, seq(
        choice($.primitive, $.pointer_type, $.array_type, $.map_type, $.fn_type),
        optional(seq("(", choice("_", $.identifier), ")")),
      )),
    for_: ($) =>
      seq(optional(seq(field("label", $.identifier), ":")), choice(token("for"), token("#for")), optional($.for_condition), $.block),
    for_condition: ($) =>
      choice(
        prec(
          1,
          seq(
            choice(
              $.identifier,
              seq($.identifier, ":", $.type),
              seq("*", $.identifier),
            ),
            // for x, i in xs or for k, *v in m.
            optional(seq(",", optional("*"), field("index", $.identifier))),
            token("in"),
            choice($.range, $.expression),
          ),
        ),
        $.expression,
      ),
    defer: ($) =>
      seq(
        token("defer"),
        choice(
          $.block,
          $.call,
          $.catch_,
          $.assignment,
          $.if_,
          $.case_,
          $.for_,
          $.panic,
          $.asm,
          $.clear,
          $.push,
          $.delete,
          $.remove,
          $.reserve,
          $.set,
        ),
      ),
    errdefer: ($) =>
      seq(
        token("errdefer"),
        choice(
          $.block,
          $.call,
          $.catch_,
          $.assignment,
          $.if_,
          $.case_,
          $.for_,
          $.panic,
          $.asm,
          $.clear,
          $.push,
          $.delete,
          $.remove,
          $.reserve,
          $.set,
        ),
      ),
    assignment: ($) =>
      prec(
        PREC.EQUALITY,
        seq(
          $.primary,
          choice(
            "=",
            "+=",
            "-=",
            "*=",
            "/=",
            "%=",
            "&=",
            "|=",
            ">>=",
            "<<=",
            "^=",
          ),
          $.expression,
        ),
      ),
    static_assert: ($) =>
      seq(token("#assert"), "(", $.expression, optional(seq(",", $.string_)), ")"),
    panic: ($) => seq(token("#panic"), "(", $.expression, ")"),
    take: ($) => seq(token("#take"), "(", $.expression, ")"),
    // #asm("text {}", operands...) or #asm({ "line" "line" }, operands...).
    asm: ($) =>
      seq(
        token("#asm"),
        "(",
        choice($.string_, $.asm_lines),
        repeat(seq(",", $.expression)),
        optional(","),
        ")",
      ),
    asm_lines: ($) => seq("{", repeat($.string_), "}"),
    range: ($) => seq($.expression, choice("..", "..="), $.expression),
    type_qualifier: ($) => seq(":", $.type),
    _type_body: ($) =>
      choice(
        $.paren_type,
        $.generic_type,
        $.field_type,
        $.array_type,
        $.map_type,
        $.fn_type,
        $.pointer_type,
        $.primitive,
        $.vector_type,
        $.type_from_id,
      ),
    type: ($) =>
      prec.right(
        choice(
          $.union_type,
          $._type_body,
        ),
      ),
    paren_type: ($) => seq("(", $.type, ")"),
    union_type: ($) => prec.left(1, seq($.type, "|", $.type)),
    fallible_type: ($) =>
      prec.right(
        choice(
          seq($.type, "!", optional($.type)),
          seq("!", optional($.type)),
        ),
      ),
    generic_type: ($) =>
      prec(2, seq($.field_type, "<", commaSep1($.type), ">")),
    field_type: ($) =>
      prec.right(seq($.identifier, repeat(seq(".", $._member)))),
    array_type: ($) =>
      choice(
        seq("[", "..", "]", $.type),
        seq("[", optional(field("length", choice("_", $.expression))), "]", optional(token("const")), $.type),
      ),
    map_type: ($) =>
      seq(
        token("map"),
        "[",
        $.type,
        optional(seq(",", $.expression, ",", $.expression)),
        "]",
        $.type,
      ),
    pointer_type: ($) =>
      seq("*", optional(token("const")), $.type),
    primitive: (_) =>
      token(
        choice(
          "i8",
          "i16",
          "i32",
          "i64",
          "i128",
          "u8",
          "u16",
          "u32",
          "u64",
          "u128",
          "f32",
          "f64",
          "isize",
          "usize",
          "bool",
          "str",
          "cstr",
          "rawptr",
          "any",
          "region",
        ),
      ),
    // Built-in 128-bit SIMD primitive types.
    vector_type: (_) =>
      choice("u8x16", "i8x16", "u16x8", "i16x8", "u32x4", "i32x4", "u64x2", "i64x2", "f32x4", "f64x2"),
    type_from_id: ($) => seq(token("#type"), "(", $.expression, ")"),
    // No precedence on the result: a global of function type followed by a
    // fn declaration parses both ways until the next token decides.
    fn_type: ($) =>
      seq(
        token("fn"),
        "(",
        commaSep($.fn_type_parameter),
        ")",
        optional(choice($.fallible_type, $.type)),
        optional(seq(token("in"), token("region"))),
      ),
    // Parameter names in a function type are documentation only.
    fn_type_parameter: ($) =>
      seq(optional(seq(field("name", $.identifier), ":")), $.type),
    expression: ($) =>
      choice(
        $.literal,
        $.primary,
        $.unary_prefix,
        $.try_,
        $.catch_,
        $.if_expr,
        $.case_expr,
        $.binary,
        $.pointer_slice,
        $.wrapping,
        $.float_op,
        $.simd_op,
        $.load,
        $.typeof,
        $.metaof,
        $.target_directive,
        $.region_config,
        $.asm,
        $.volatile_load,
        $.volatile_store,
      ),
    try_: ($) => prec(PREC.PREFIX, seq(token("try"), $.expression)),
    _catch_ctrl: ($) =>
      choice(
        $.return_,
        $.fail_,
        $.break_,
        $.continue_,
        $.yield_,
        $.panic,
      ),
    catch_: ($) =>
      prec.right(
        PREC.ASSIGN,
        seq(
          $.expression,
          token("catch"),
          choice(
            $.block,
            prec(1, seq(field("binding", $.identifier), $.block)),
            prec(2, $._catch_ctrl),
            prec(2, seq(field("binding", $.identifier), $._catch_ctrl)),
            $.expression,
          ),
        ),
      ),
    value_block: ($) =>
      choice(
        $.block,
        seq("{", $.expression, "}"),
      ),
    if_expr: ($) =>
      seq(
        token("if"),
        $.expression,
        $.value_block,
        token("else"),
        choice($.if_expr, $.value_block),
      ),
    case_expr: ($) =>
      seq(token("case"), $.expression, "{", repeat($.case_expr_arm), "}"),
    case_expr_arm: ($) =>
      choice(
        seq($.type_pattern, repeat(seq(",", $.type)), "=>", choice(seq("{", $.expression, "}"), $.statement, $.expression)),
        seq(
          choice(
            seq("_", optional(seq("(", commaSep1(choice($.expression, $.pointer_binding)), ")"))),
            seq($.case_pattern, repeat(seq(",", $.case_pattern))),
          ),
          "=>",
          choice(seq("{", $.expression, "}"), $.statement, $.expression),
        ),
      ),
    // What indexing, calls and field access apply to: a primary, or a
    // builtin's result, as in #slice(p, n)[i]. Hidden, so trees keep their shape.
    _postfix_base: ($) =>
      prec(PREC.POSTFIX, choice(
        $.primary,
        $.string_,
        $.array_literal,
        $.fn_literal,
        $.pointer_slice,
        $.wrapping,
        $.float_op,
        $.simd_op,
        $.load,
        $.typeof,
        $.metaof,
        $.target_directive,
        $.volatile_load,
      )),
    primary: ($) =>
      choice(
        $.cast,
        $.take,
        $.alloc,
        $.alloc_many,
        $.pop,
        $.delete,
        $.remove,
        $.reserve,
        $.get,
        $.set,
        $.comptime_field,
        $.comptime_variant,
        $.generic_instantiation,
        $.identifier,
        $.enum_shorthand,
        $.unary_postfix,
        $.group,
        $.call,
        $.field_access,
        $.index,
      ),
    generic_instantiation: ($) =>
      prec(PREC.POSTFIX, seq(
        choice($.identifier, $.field_access),
        token.immediate("<"),
        commaSep1($.type),
        ">",
      )),
    enum_shorthand: ($) =>
      prec(PREC.POSTFIX, seq(".", $._member)),
    group: ($) => seq("(", $.expression, ")"),
    binary: ($) =>
      choice(
        ...[
          ["||", PREC.LOGICAL_OR],
          ["&&", PREC.LOGICAL_AND],
          ["==", PREC.EQUALITY],
          ["!=", PREC.EQUALITY],
          [token("in"), PREC.EQUALITY],
          [">", PREC.RELATIONAL],
          ["<", PREC.RELATIONAL],
          [">=", PREC.RELATIONAL],
          ["<=", PREC.RELATIONAL],
          ["|", PREC.BIT_OR],
          ["^", PREC.BIT_XOR],
          ["&", PREC.BIT_AND],
          ["<<", PREC.SHIFT],
          [">>", PREC.SHIFT],
          ["+", PREC.ADD],
          ["-", PREC.ADD],
          ["*", PREC.MUL],
          ["/", PREC.MUL],
          ["%", PREC.MUL],
        ].map(([op, p]) => prec.left(p, seq($.expression, op, $.expression))),
      ),
    unary_prefix: ($) =>
      prec(PREC.PREFIX, seq(choice("-", "&", "!", "~"), $.expression)),
    unary_postfix: ($) => prec(PREC.POSTFIX, seq($.expression, ".*")),
    call: ($) =>
      prec(
        PREC.POSTFIX,
        seq($._postfix_base, "(", field("call_args", commaSep(choice($.expression, $.pointer_binding))), ")"),
      ),
    pointer_binding: ($) => seq("*", $.identifier),
    field_access: ($) =>
      prec(PREC.POSTFIX, seq($._postfix_base, ".", $._member)),
    index: ($) =>
      prec(
        PREC.POSTFIX,
        seq(
          $._postfix_base,
          "[",
          choice(
            $.expression,
            "..",
            seq("..", $.expression),
            seq($.expression, ".."),
            seq($.expression, "..", $.expression),
          ),
          "]",
        ),
      ),
    load: ($) => seq(token("#load"), "(", $.string_, ")"),
    pointer_slice: ($) =>
      seq(token("#slice"), "(", $.expression, ",", $.expression, ")"),
    typeof: ($) =>
      seq(token("#typeof"), "(", choice($.type, $.expression), ")"),
    comptime_field: ($) =>
      seq(token("#field"), "(", $.expression, ",", $.identifier, ")"),
    comptime_variant: ($) =>
      seq(
        token("#variant"),
        "(",
        choice(seq($.type, ",", $.identifier), $.identifier),
        ")",
      ),
    metaof: ($) =>
      seq(choice(token("#metaof"), token("#has_meta")), "(", choice($.type, $.expression), ",", $.type, ")"),
    alloc: ($) =>
      seq(
        choice(token("#alloc"), token("#try_alloc")),
        "(",
        $.type,
        ")",
      ),
    alloc_many: ($) =>
      seq(
        choice(token("#alloc_many"), token("#try_alloc_many")),
        "(",
        $.type,
        ",",
        $.expression,
        ")",
      ),
    clear: ($) => seq(token("#clear"), "(", $.expression, ")"),
    push: ($) => seq(token("#push"), "(", $.expression, ",", $.expression, ")"),
    pop: ($) => seq(token("#pop"), "(", $.expression, ")"),
    delete: ($) => seq(token("#delete"), "(", $.expression, ",", $.expression, ")"),
    remove: ($) => seq(token("#remove"), "(", $.expression, ",", $.expression, ")"),
    reserve: ($) =>
      seq(choice(token("#reserve"), token("#try_reserve")), "(", $.expression, ",", $.expression, ")"),
    get: ($) => seq(token("#get"), "(", $.expression, ",", $.expression, ")"),
    set: ($) =>
      seq(token("#set"), "(", $.expression, ",", $.expression, ",", $.expression, ")"),
    // Exactly one access of an integer type at an address.
    volatile_load: ($) =>
      seq(token("#volatile_load"), "(", $.type, ",", $.expression, ")"),
    volatile_store: ($) =>
      seq(token("#volatile_store"), "(", $.type, ",", $.expression, ",", $.expression, ")"),
    // #wrapping(e): e's arithmetic wraps instead of overflowing.
    wrapping: ($) => seq(token("#wrapping"), "(", $.expression, ")"),
    // Floating-point operations the hardware has.
    float_op: ($) =>
      seq(
        choice(
          token("#sqrt"),
          token("#floor"),
          token("#ceil"),
          token("#trunc"),
          token("#round"),
          token("#fma"),
          token("#clz"),
          token("#ctz"),
          token("#popcnt"),
        ),
        "(",
        commaSep1($.expression),
        ")",
      ),
    simd_op: ($) =>
      seq(
        token("#simd"),
        "(",
        commaSep1($.expression),
        ")",
      ),
    cast: ($) =>
      seq(
        choice(token("#cast"), token("#bitcast")),
        "(",
        $.type,
        ",",
        $.expression,
        ")",
      ),
    literal: ($) =>
      choice(
        $.bool_,
        $.null_,
        $.number_,
        $.string_,
        $.char_,
        $.struct_literal,
        $.array_literal,
        $.fn_literal,
      ),
    fn_literal: ($) =>
      seq(
        token("fn"),
        "(",
        commaSep($.fn_param),
        ")",
        optional(choice($.fallible_type, $.type)),
        optional($.region_clause),
        $.block,
      ),
    struct_literal: ($) =>
      choice(
        seq(
          seq($.identifier, repeat(seq(".", $._member))),
          "{",
          commaSep($.struct_literal_member),
          "}",
        ),
        seq(
          field("instance", $.generic_instantiation),
          "{",
          commaSep($.struct_literal_member),
          "}",
        ),
        seq(
          ".",
          "{",
          commaSep($.struct_literal_member),
          "}",
        ),
        seq(
          $.vector_type,
          "{",
          commaSep($.struct_literal_member),
          "}",
        ),
      ),
    struct_literal_member: ($) =>
      seq(reserved("member", $.identifier), optional(seq(":", $.expression))),
    array_literal: ($) => seq("[", commaSep($.expression), "]"),
    bool_: (_) => choice("true", "false"),
    null_: (_) => "nil",
    number_: (_) =>
      token(
        choice(
          /0x[0-9A-Fa-f_]+/,
          /0b[01_]+/,
          /0o[0-7_]+/,
          /([0-9][0-9_]*\.[0-9][0-9_]*|\.[0-9][0-9_]*)([eE][+-]?[0-9][0-9_]*)?/,
          /[0-9][0-9_]*[eE][+-]?[0-9][0-9_]*/,
          /[0-9][0-9_]*/,
        ),
      ),
    string_: ($) =>
      choice(
        seq(
          '"',
          // Above comments, so text such as "//" stays the string's.
          repeat(choice($.escape_sequence, token.immediate(prec(1, /[^"\\\n]+/)))),
          '"',
        ),
        token(seq("`", /[^`]*/, "`")),
      ),
    char_: ($) =>
      seq("'", choice($.escape_sequence, token.immediate(/[^'\\\n]/)), "'"),
    escape_sequence: (_) =>
      token.immediate(
        seq(
          "\\",
          choice(/[nrt0\\"']/, /x[0-9A-Fa-f]{2}/, /u\{[0-9A-Fa-f]{1,6}\}/),
        ),
      ),
    identifier: (_) => /[A-Za-z_][A-Za-z0-9_]*/,
    // A member name follows its dot on the same line, so a dot left at the
    // end of a line does not take the next line's first word. The lower
    // precedence keeps that word a keyword during error recovery.
    _member: ($) => alias(token.immediate(prec(-1, /[A-Za-z_][A-Za-z0-9_]*/)), $.identifier),
    comment: (_) =>
      token(
        choice(
          seq("//", /[^\n]*/),
          seq("/*", repeat(choice(/[^*]/, /\*[^/]/)), "*/"),
        ),
      ),
  },
});
