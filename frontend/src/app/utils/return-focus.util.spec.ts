import { returnFocus } from './return-focus.util';

describe('returnFocus', () => {
  let opener: HTMLButtonElement;
  let main: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    main = document.createElement('main');
    main.id = 'main-content';
    main.tabIndex = -1;
    opener = document.createElement('button');
    main.append(opener);
    document.body.append(main);
  });

  afterEach(() => {
    main.remove();
    vi.useRealTimers();
  });

  it('goes back to the opener', () => {
    returnFocus(opener, document);
    vi.runAllTimers();
    expect(document.activeElement).toBe(opener);
  });

  it('goes to the page when the opener is gone', () => {
    opener.remove();
    returnFocus(opener, document);
    vi.runAllTimers();
    expect(document.activeElement).toBe(main);
  });

  it('leaves the focus where somebody put it meanwhile', () => {
    const next = document.createElement('button');
    main.append(next);
    opener.remove();
    returnFocus(opener, document);
    next.focus();
    vi.runAllTimers();
    expect(document.activeElement).toBe(next);
  });
});
