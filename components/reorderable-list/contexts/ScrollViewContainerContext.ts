import React, {Dispatch, SetStateAction} from 'react';

import {SharedValue} from 'react-native-reanimated';

interface ScrollViewContainerContextData {
  scrollViewContainerRef: React.RefObject<any>;
  scrollViewPageXY: SharedValue<number>;
  scrollViewSize: SharedValue<number>;
  scrollViewScrollOffsetXY: SharedValue<number>;
  scrollViewScrollEnabledProp: SharedValue<boolean>;
  outerScrollGesture: any;
  setScrollViewForceDisableScroll: Dispatch<SetStateAction<boolean>>;
}

export const ScrollViewContainerContext = React.createContext<
  ScrollViewContainerContextData | undefined
>(undefined);
