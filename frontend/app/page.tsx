import Header from './components/Header';
import Footer from './components/Footer';
import VideoGrid from './components/VideoGrid';


export default function Home() {
  return (
    <div className="dark:bg-zinc-900 p-4 flex flex-col min-h-screen">
      <Header></Header>
      <VideoGrid></VideoGrid>
      <Footer></Footer>
    </div>
  );
}
