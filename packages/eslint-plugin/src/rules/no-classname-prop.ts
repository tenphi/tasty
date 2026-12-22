import { createRule } from '../create-rule.js';
import { TastyContext } from '../context.js';
import {
  tastyComponentPropListeners,
  tastyOptionListeners,
} from './tasty-component-props.js';

export default createRule<[], 'noClassNameProp' | 'noClassNameOption'>({
  name: 'no-classname-prop',
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer Tasty styling and data-element identities over className, as a prop or a tasty() option',
    },
    messages: {
      noClassNameProp:
        "Avoid the 'className' prop on Tasty components. Keep styling in Tasty; for sub-element styling, use data-element=\"Name\" and define the matching capitalized sub-element in the parent's styles. If a third-party library requires classes, explicitly disable tasty/no-classname-prop for this usage with an ESLint comment and a reason.",
      noClassNameOption:
        "Avoid the 'className' option of tasty(): every instance gets the class. Put the component's CSS in 'styles'. If a third-party library requires the class, explicitly disable tasty/no-classname-prop for this usage with an ESLint comment and a reason.",
    },
    schema: [],
  },
  defaultOptions: [],
  create(context) {
    const ctx = new TastyContext(context);
    return {
      ...tastyComponentPropListeners(ctx, (name, node) => {
        if (name === 'className')
          context.report({ node, messageId: 'noClassNameProp' });
      }),
      ...tastyOptionListeners(ctx, (name, node) => {
        if (name === 'className')
          context.report({ node, messageId: 'noClassNameOption' });
      }),
    };
  },
});
