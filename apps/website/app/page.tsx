import Home from './home/Home';
import ContainerExample from './home/ContainerExample';
import BrandExample from './home/BrandExample';
import BehindTasty from './home/Behind';
import Benchmark from './home/Benchmark';
import { CallToAction, Shipping, Workflows } from './home/Workflows';

export default function Page() {
  return (
    <Home>
      <ContainerExample />
      <BrandExample />
      <Benchmark />
      <Workflows />
      <Shipping />
      <BehindTasty />
      <CallToAction />
    </Home>
  );
}
