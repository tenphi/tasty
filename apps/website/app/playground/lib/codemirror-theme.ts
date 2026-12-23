import { EditorView } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';

export const tastyEditorTheme = EditorView.editorAttributes.of({
  class: 'tasty-editor',
});
export const suppressLezerHighlight = EditorView.editorAttributes.of({
  class: 'cm-shiki',
});

const highlighting = HighlightStyle.define([
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    class: 'sh-c',
  },
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
      tags.definitionKeyword,
      tags.typeName,
      tags.typeOperator,
    ],
    class: 'sh-k',
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.character],
    class: 'sh-s',
  },
  {
    tag: [tags.number, tags.bool, tags.null],
    class: 'sh-n',
  },
  {
    tag: [tags.propertyName],
    class: 'sh-r',
  },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.definition(tags.variableName)),
    ],
    class: 'sh-f',
  },
  {
    tag: [tags.variableName, tags.definition(tags.variableName)],
    class: 'sh-text',
  },
  {
    tag: [tags.operator, tags.compareOperator, tags.logicOperator],
    class: 'sh-o',
  },
  {
    tag: [
      tags.punctuation,
      tags.paren,
      tags.brace,
      tags.squareBracket,
      tags.angleBracket,
      tags.separator,
      tags.derefOperator,
    ],
    class: 'sh-p',
  },
  {
    tag: [tags.tagName, tags.standard(tags.tagName)],
    class: 'sh-f',
  },
  {
    tag: [tags.attributeName],
    class: 'sh-v',
  },
  {
    tag: [tags.attributeValue],
    class: 'sh-s',
  },
  {
    tag: [tags.atom, tags.unit, tags.color],
    class: 'sh-t',
  },
  {
    tag: [tags.meta, tags.annotation, tags.processingInstruction],
    class: 'sh-k',
  },
  {
    tag: [tags.className, tags.namespace],
    class: 'sh-t',
  },
  {
    tag: [tags.regexp],
    class: 'sh-s',
  },
  {
    tag: [tags.self],
    class: 'sh-k',
  },
  {
    tag: tags.invalid,
    class: 'sh-invalid',
  },
]);

export const tastyHighlightStyle = syntaxHighlighting(highlighting);
export const tastyCodeMirrorTheme = [tastyEditorTheme, tastyHighlightStyle];
