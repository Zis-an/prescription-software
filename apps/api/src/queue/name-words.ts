/**
 * Hand-checked Bangla spellings of names as Bangladeshis write and say them.
 * They win over the learned list in assets/names/en-bn.txt. Entries look like
 * "spelling,spelling=বাংলা".
 */
const WORDS = `
md,mohd,mohammad,mohammed,mohammod,mohamad,mohamed,mohammud,mahammad=মোহাম্মদ
muhammad,muhammed,muhammod,muhamad=মুহাম্মদ
mst,most,mosa,mosammat,mosammot,moshammat,moshammot,mossammat,musammat,mosamat,moshamat,mosammod,mosammet,moshammet=মোসাম্মত
dr=ডাক্তার prof,professor=প্রফেসর engr,engg=ইঞ্জিনিয়ার adv,advocate=অ্যাডভোকেট mr=মিস্টার mrs=মিসেস ms=মিস haji,hazi=হাজি alhaj,alhaz,alhajj=আলহাজ
maulana,mowlana,mawlana,moulana=মাওলানা hafez,hafej=হাফেজ mufti=মুফতি al=আল bin=বিন bint,binta,binte=বিনতে ibn,ibne=ইবনে abu=আবু umme,ummey=উম্মে ul=উল ur=উর us=উস ud=উদ
sk,sheikh,shaikh,shekh,shaik,sheik=শেখ syed,sayed,sayeed,syad,saiyed,sayyed=সৈয়দ syeda,sayeda,sayeeda=সৈয়দা kazi,kazy,quazi,qazi,kaji=কাজী
hossain,hossen,hosain,hosen,hussain,husain,hussein,hossian,hossein,hossien=হোসেন hasan,hassan,hossan,hasaan=হাসান
rahman,rahaman,rohman,rehman=রহমান islam,eslam=ইসলাম uddin,uddeen,udin,udddin=উদ্দিন ahmed,ahamed,ahammed,ahmmad=আহমেদ ahmad,ahammad=আহমদ
akter,aktar,actar,akther,akhter,akhtar,akhtter,aktter=আক্তার khatun,khatoon,khaton=খাতুন begum,begom,begam=বেগম sultana=সুলতানা jahan,zahan=জাহান
parvin,parveen,pervin,perveen,parween,perween,parbin,perbin=পারভীন yasmin,yeasmin,yasmeen,jasmin,yesmin,easmin,iasmin,yeasmeen=ইয়াসমিন
khan=খান khanam,khanom,khanum=খানম alam,alom=আলম ali,aly=আলী mia,miah,miya,miyah,miyan=মিয়া haque,haq,huq,hoque,hok,hoq,hak,houqe,haqe=হক
chowdhury,choudhury,chowdhuri,choudhuri,choudhary,chowdhary,chaudhury,chaudhuri,chowdury,choudury,chawdhury=চৌধুরী
sarkar,sarker,sorkar,sircar,sarcar=সরকার talukder,talukdar,taluqdar,tallukder=তালুকদার majumder,majumdar,mojumder,mojumdar,mazumder,mazumdar,mozumder=মজুমদার
bhuiyan,bhuiya,bhuyan,bhuyian,bhuian,bhunia,bhuniya,vuyan,vhuiyan=ভূঁইয়া mondal,mondol,mandal=মণ্ডল sikder,sikdar,shikder,shikdar=শিকদার
howlader,howladar,hawlader,hawladar,haolader,haoladar=হাওলাদার khandaker,khandakar,khondokar,khondoker,khondaker,khondakar,khandoker,khandokar,khondkar,khandker=খন্দকার
siddique,siddik,siddiq,siddiqe=সিদ্দিক siddiqui,siddiky,siddiki,siddiquee=সিদ্দিকী biswas,bishwas,biswash,bishwash=বিশ্বাস
mollah,molla,mulla,mullah=মোল্লা mridha,mrida,mirda=মৃধা dewan,deowan=দেওয়ান munshi,munsi=মুন্সি prodhan,pradhan=প্রধান matubbar,matubber,matabbar,motubbar=মাতব্বর
bepari,bapari,byapari=বেপারী fakir,fokir=ফকির gazi,ghazi=গাজী mir=মীর pathan=পাঠান mallik,mallick,malik,mollick,mollik=মল্লিক malek=মালেক
patwary,patwari,patowary,patowari,patuary=পাটোয়ারী joarder,joardar,joardder,joyardar,joyarder=জোয়ার্দার akand,akanda,akhand,akhanda=আকন্দ
sareng,serang=সারেং master=মাস্টার khalifa=খলিফা lashkar,laskar,lasker,loshkor=লস্কর havildar=হাবিলদার
das,dash=দাস roy,ray=রায় dey,de=দে saha=সাহা pal=পাল paul=পল deb,dev=দেব nath=নাথ debnath=দেবনাথ ghosh,ghose=ঘোষ barua,borua=বড়ুয়া kundu=কুণ্ডু shil,sheel,sil=শীল
chakraborty,chakrabarty,chakraborti,chakroborty,chokroborty,chakrabortty,chakravarty=চক্রবর্তী bhattacharya,bhattacharjee,bhattacharjya,vattacharya=ভট্টাচার্য
banerjee,banarjee=ব্যানার্জি chatterjee=চ্যাটার্জি mukherjee=মুখার্জি dutta,datta=দত্ত sen=সেন basu,bose,bosu=বসু guha=গুহ mitra=মিত্র gupta=গুপ্ত
kumar=কুমার chandra,chondro,chondra=চন্দ্র krishna=কৃষ্ণ rani,rany=রানী bala=বালা devi,debi=দেবী adhikari,adhikary,odhikari=অধিকারী
sutradhar,sutrodhar,sutradhor=সূত্রধর karmakar,karmokar,karmaker=কর্মকার podder,poddar=পোদ্দার bhowmik,bhoumik,bhowmick=ভৌমিক haldar,halder,holdar,holder=হালদার
pramanik,pramanick,promanik,paramanik=প্রামাণিক modak,modok=মোদক malakar=মালাকার goswami=গোস্বামী acharya,acharjee,acharjya=আচার্য barman,bormon=বর্মন
chakma=চাকমা marma=মার্মা tripura=ত্রিপুরা tanchangya=তঞ্চঙ্গ্যা sangma=সাংমা gomes,gomez=গোমেজ costa=কস্তা rozario,rosario=রোজারিও corraya=কড়াইয়া cruze,cruj=ক্রুজ
abdul,abudl,abdull=আব্দুল abdur=আব্দুর abdus=আব্দুস abdullah,abdulla=আব্দুল্লাহ abul=আবুল
karim,kareem,korim=করিম rahim,raheem,rohim=রহিম kabir,kabeer,kobir=কবির rafiq,rafik,rofik,rofiq=রফিক rafiqul,rafikul,rofikul=রফিকুল
rashid,roshid=রশিদ rashidul,roshidul=রশিদুল habib=হাবিব habibur=হাবিবুর aziz,ajij,azij=আজিজ jalil=জলিল khalil=খলিল hamid=হামিদ majid,mazid=মজিদ
mannan=মান্নান salam=সালাম kalam=কালাম bari=বারী barek=বারেক sattar=সাত্তার gafur=গফুর gaffar,goffar=গফফার jabbar=জব্বার sobhan,subhan=সোবহান hannan=হান্নান
kader,quader,qader,kadir=কাদের latif,lotif=লতিফ wahab,ohab=ওয়াহাব wahed,wahid=ওয়াহিদ ahad=আহাদ samad=সামাদ matin,motin=মতিন momen,mumin=মোমেন
rouf,rauf,rawuf=রউফ hai=হাই alim=আলিম hakim=হাকিম baten=বাতেন zaher,jaher=জাহের baki,baqui=বাকি kayum,kaium,quayum=কাইয়ুম
golam,gulam,gholam=গোলাম mostafa,mostofa,mustafa,mustofa,mostapha,mustapha=মোস্তফা rabbani,robani=রব্বানী kibria,kibriya=কিবরিয়া mawla,moula,mowla=মাওলা sarwar,sarowar,sarower=সারোয়ার
nur,noor=নুর nurul,noorul=নুরুল nobi,nabi=নবী nurunnabi=নুরুন্নবী nurun=নুরুন amin=আমিন aminul=আমিনুল ruhul=রুহুল kamal=কামাল jamal=জামাল kamrul=কামরুল
shahidul,sahidul=শহিদুল shahid,sahid=শহীদ zahidul,jahidul,zahedul,jahedul=জাহিদুল zahid,jahid,zahed,jahed=জাহিদ zahirul,jahirul,zohirul=জহিরুল
shafiqul,shafikul,safiqul,safikul,sofiqul,sofikul=শফিকুল shafiq,shafik,safiq,safik=শফিক mahmud,mahmood=মাহমুদ mahmudul=মাহমুদুল
mahbub=মাহবুব mahbubur=মাহবুবুর mahfuz,mahfuj=মাহফুজ mahfuzur,mahfujur=মাহফুজুর mizanur,mijanur=মিজানুর mizan,mijan=মিজান
monir,munir,manir=মনির monirul,munirul=মনিরুল moniruzzaman,monirujjaman,muniruzzaman=মনিরুজ্জামান zaman,jaman=জামান
saiful,soiful,sayful=সাইফুল saif=সাইফ shamsul,samsul=শামসুল shamsuddin,samsuddin=শামসুদ্দিন nazrul,najrul=নজরুল nazmul,najmul=নাজমুল
ashraful,asraful=আশরাফুল ashraf,asraf=আশরাফ anwar,anower,anowar=আনোয়ার delwar,delowar,delower,deloar=দেলোয়ার
iqbal,ikbal,ekbal=ইকবাল imran,emran=ইমরান faruk,faruq,farooq,faroque,faruque=ফারুক masud,masood,mashud=মাসুদ mamun,mamoon=মামুন
selim,salim=সেলিম nasim,nasem=নাসিম wasim,osim,oshim=ওয়াসিম shamim,samim=শামীম sohel,sohail,suhail=সোহেল rubel=রুবেল sumon,suman=সুমন
babul=বাবুল dulal=দুলাল liton,litan=লিটন milton=মিল্টন ripon=রিপন rimon=রিমন polash,palash=পলাশ shanto,santo=শান্ত hridoy,ridoy=হৃদয়
akash,akas=আকাশ sagor,sagar=সাগর tuhin=তুহিন joy=জয় rony,roni=রনি jony,joni,johnny=জনি sunny=সানি tony=টনি shuvo,subho,shubho,suvo=শুভ
ovi,obhi,avi,abhi=অভি opu,apu=অপু nipu=নিপু bappy,bappi=বাপ্পি shakib,sakib,shaqib,saqib=সাকিব rakib,raqib=রাকিব rakibul,raqibul=রাকিবুল
sabbir,shabbir=সাব্বির tanvir,tanveer,tanbir=তানভীর nahid,naheed=নাহিদ arif,aref=আরিফ ariful=আরিফুল sajib,sajeeb,shajib=সজীব rajib,rajeeb=রাজীব
tarek,tariq,tareq,tarik=তারেক tariqul,tarikul,tarekul=তরিকুল tahmid,tahmeed=তাহমিদ taufik,toufik,tawfiq,toufiq,taufiq,towfiq,towfik=তৌফিক
morshed,murshed,murshid=মোর্শেদ morsheda=মোর্শেদা kawsar,kawser,kausar,kauser,kowsar,kowser,kawshar=কাওসার tofael,tofayel=তোফায়েল tofazzal,tofajjal,tofazzel=তোফাজ্জল
mehedi,mehdi,mahdi,mehedy=মেহেদী fahim,faheem=ফাহিম naim,nayeem,nayem,naiem,naeem=নাঈম faysal,faisal,foysal=ফয়সাল raihan,rayhan,rehan=রায়হান
shahriar,shahriyar,shariar,shahariar,shaharier,shariyar,sahriar=শাহরিয়ার asif,ashif=আসিফ adnan=আদনান arman=আরমান tamim=তামিম mushfiq,musfiq=মুশফিক mushfiqur,musfiqur=মুশফিকুর
rafi=রাফি rafiul=রাফিউল akib,aqib,aquib=আকিব niloy,neloy=নিলয় himel,hemel=হিমেল rabbi,robbi=রাব্বী arnob,ornob=অর্ণব antor,ontor=অন্তর
rifat,refat=রিফাত sifat=সিফাত ashik,ashiq=আশিক robin=রবিন irfan,erfan=ইরফান sharif,sarif,shorif=শরীফ fuad,foad=ফুয়াদ
ishtiak,ishtiaq,istiak,istiaq=ইশতিয়াক sadman,shadman=সাদমান nazmus,najmus=নাজমুস tushar,tusher=তুষার robiul,rabiul=রবিউল
safat=সাফাত fahad,fahd=ফাহাদ nihal=নিহাল hasib=হাসিব hasibul=হাসিবুল adib=আদিব redwan,ridwan=রেদওয়ান rezwan,rejwan=রেজওয়ান shafin=শাফিন
ekramul,ikramul=একরামুল abrar=আবরার parvez,parvej,pervez=পারভেজ abir=আবির jawad,jaoad=জাওয়াদ imtiaz,imtiaj=ইমতিয়াজ salahuddin,sallauddin,salauddin=সালাহউদ্দিন
zia,jia=জিয়া ziaur,jiaur=জিয়াউর ziaul,jiaul=জিয়াউল sazzad,sajjad,shajjad=সাজ্জাদ omar,omor,umar=ওমর akram=আকরাম khaled,khalid=খালেদ
moin=মইন main=মাইন mainul,moinul=মাইনুল reza,reja=রেজা shaon,shawon,shaown=শাওন mustafizur,mostafizur=মোস্তাফিজুর sayem=সায়েম minhaz,minhaj=মিনহাজ
emon=ইমন imon=ইমন jubair,jobayer,zubair,zobayer,jubayer=জুবায়ের jamil=জামিল rahat=রাহাত shakil,sakil=শাকিল miraj,meraj=মিরাজ maruf,maroof=মারুফ
fazle=ফজলে fazlul=ফজলুল shahin,shaheen=শাহীন shihab,shehab=শিহাব shah=শাহ anamul,enamul=এনামুল ullah=উল্লাহ
hafiz,hafij=হাফিজ tawhid,touhid,tauhid=তাওহিদ junayed,junaid=জুনায়েদ injamul=ইনজামুল salehin=সালেহিন mortuza,murtaza,mortoza,murtuza=মর্তুজা
saikot,soikot,shaikat,saikat=সৈকত rafin=রাফিন alvi,alvee=আলভী nafi=নাফি prottoy,prottyo=প্রত্যয় pranto=প্রান্ত shafayet,shafayat=শাফায়াত
mushfiqul,musfiqul=মুশফিকুল nirob,nirab=নীরব shovon,shobhon,sovon=শোভন tomal=তমাল tamzid,tamjid=তামজিদ zahin,jahin=জাহিন sizan,shijan=সিজান
farabi=ফারাবী iftekhar,iftekher,ifthekhar=ইফতেখার ershad,irshad=এরশাদ ershadul=এরশাদুল emdadul,imdadul=এমদাদুল emdad=এমদাদ
ibrahim=ইব্রাহিম ismail=ইসমাইল yusuf,yousuf,iusuf,eusuf=ইউসুফ younus,yunus,iunus,eunus=ইউনূস yakub,iakub=ইয়াকুব musa=মুসা harun=হারুন
ayub,aiub=আইয়ুব idris=ইদ্রিস ishaq,ishak=ইসহাক zakaria,jakaria=জাকারিয়া lokman,luqman=লোকমান osman,usman=ওসমান solaiman,sulaiman=সোলায়মান
javed,jabed=জাবেদ zeeshan,zisan,jisan=জিসান jishan=জিশান mahtab,mehtab=মাহতাব farhan=ফারহান ayaan,ayan=আয়ান
arafat=আরাফাত araf=আরাফ anas=আনাস adiyan=আদিয়ান tahsin,tahseen=তাহসিন fardin=ফারদিন wasif=ওয়াসিফ
tonmoy,tanmoy=তন্ময় pritom,pritam=প্রীতম bijoy,bijay=বিজয় sanjoy,sanjay=সঞ্জয় swapan,shapan=স্বপন tapan,topon=তপন
ratan,roton=রতন partha,partho=পার্থ dip,deep=দীপ dipu=দিপু amit=অমিত sumit=সুমিত avijit,abhijit=অভিজিৎ biswajit,bishwajit=বিশ্বজিৎ
sujit=সুজিত subrata,subroto=সুব্রত utpal=উৎপল uttam=উত্তম gautam,goutam=গৌতম anupam=অনুপম arup=অরূপ anup=অনুপ pranab,pronob=প্রণব
dilip=দিলীপ sunil=সুনীল anil=অনিল nikhil=নিখিল shushil,sushil=সুশীল bimal=বিমল nirmal=নির্মল shyamal,shamol=শ্যামল badal=বাদল
rahima,rohima=রহিমা karima=করিমা fatema,fatima,fathima=ফাতেমা ayesha,aysha,aisha,ayesa,aesha=আয়েশা khadija,khadiza=খাদিজা
rabeya,rabia,rabea=রাবেয়া salma=সালমা nasrin,nasreen,nazrin=নাসরিন nazma,najma=নাজমা shahana,sahana=শাহানা shahnaz,sahnaj,shahnaj=শাহনাজ
rokeya,rukeya,roqeya=রোকেয়া rukaiya=রুকাইয়া kulsum=কুলসুম amena,amina=আমেনা halima=হালিমা jamila=জামিলা
rahela=রাহেলা hasina=হাসিনা khaleda=খালেদা rasheda=রাশেদা saleha=সালেহা maleka=মালেকা monira,munira=মনিরা hamida=হামিদা
morjina,marjina=মর্জিনা shahnur=শাহনূর sufia,sufiya=সুফিয়া lutfa=লুৎফা lutfun=লুৎফুন lutfunnahar=লুৎফুন্নাহার lutfunnesa=লুৎফুন্নেছা
nurjahan,noorjahan=নুরজাহান nurunnahar=নুরুন্নাহার nahar=নাহার nesa,nessa,nisa,nissa,necha=নেছা meherun=মেহেরুন meher=মেহের
rowshan,roshan,roushon,rowsan,rowshon=রওশন ara=আরা hosne=হোসনে hosna=হোসনা dilara,delara=দিলারা gulshan=গুলশান shamsun,samsun=শামসুন
shirin,shireen=শিরিন taslima=তাসলিমা rehana,rihana=রেহানা farida=ফরিদা shahida,sahida=শহীদা jahida,zahida=জাহিদা majeda=মাজেদা
rumana=রুমানা farhana=ফারহানা nusrat,nushrat=নুসরাত jannat,zannat=জান্নাত jannatul,zannatul=জান্নাতুল ferdous,ferdaus,firdous=ফেরদৌস
ferdousi,ferdausi=ফেরদৌসী israt,ishrat,esrat=ইসরাত sumaiya,shumaiya,sumaya,sumaia=সুমাইয়া tasnim,tasneem=তাসনিম afroza,afroja=আফরোজা afroz,afroj=আফরোজ
sharmin,sarmin,sharmeen=শারমিন nadia,nadiya=নাদিয়া sadia,sadiya=সাদিয়া tania,taniya=তানিয়া sonia,soniya=সোনিয়া samia,samiya=সামিয়া
lamia,lamiya=লামিয়া faria,fariya=ফারিয়া fariha=ফারিহা maliha=মালিহা tabassum,tabassoom,tabasum=তাবাস্সুম anika,onika=আনিকা
mousumi,moushumi,mawsumi,mowsumi=মৌসুমী poly,polly,poli=পলি popy,poppy,popi=পপি mitu=মিতু nitu=নিতু shathi,sathi=সাথী laboni,labony,labani=লাবণী
jhumur=ঝুমুর dipa,deepa=দীপা pinky,pinki=পিংকি rinku=রিংকু tumpa=টুম্পা shorna,swarna,sorna=স্বর্ণা bristy,bristi,brishti,brishty=বৃষ্টি meghla=মেঘলা
jui=জুঁই keya=কেয়া shiuli,sheuli=শিউলি swapna,shopna,swopna,sopna=স্বপ্না ratna,rotna=রত্না mukta=মুক্তা shila,sheela=শিলা lipi=লিপি rupa=রূপা
baby,beby=বেবি lucky,laky,laki=লাকি happy=হ্যাপি beauty=বিউটি lovely=লাভলি sweetie,sweety=সুইটি munni,munny=মুন্নি rima=রিমা rina=রিনা ruma=রুমা
lima=লিমা shima,sima=সীমা mim,meem=মিম mou=মৌ priya,pria=প্রিয়া riya,ria=রিয়া diya,dia=দিয়া proma=প্রমা orpa,arpa=অর্পা oishi,oishy,oyshi=ঐশী
oisharja,oishorjo,aishwarya=ঐশ্বর্য mehjabin,mehzabin,mehzabeen,mehejabin,mahjabin=মেহজাবিন nowshin,nawshin,noushin,naushin=নওশিন
sanjida,sanzida,shanjida,sanjeeda=সানজিদা afsana=আফসানা farzana,farjana=ফারজানা tahmina=তাহমিনা fahmida=ফাহমিদা nahida=নাহিদা
naznin,nazneen,najnin=নাজনীন afrin,afreen=আফরিন sabrina=সাবরিনা sabrin=সাবরিন antora,ontora,antara=অন্তরা ananya,ananna,anonna=অনন্যা
tahura=তাহুরা samira=সামিরা anisha=আনিশা maha=মাহা zarin,jarin=জারিন marzia,marjia=মার্জিয়া humaira,humayra=হুমায়রা
rubaiya,rubaya=রুবাইয়া maisha,mysha,maysha=মাইশা raisa=রাইসা nabila=নাবিলা tasfia=তাসফিয়া tasmia=তাসমিয়া tasnova,tasnuva=তাসনুভা
adiba=আদিবা bushra=বুশরা nishat=নিশাত tanzila,tanjila=তানজিলা jerin,zerin=জেরিন tamanna=তামান্না marufa=মারুফা lubna=লুবনা
saima,sayma=সায়মা shayla,shaila=শায়লা shampa=শম্পা champa=চম্পা konika=কণিকা papia,papiya=পাপিয়া kohinoor,kohinur=কোহিনূর
rokshana,roxana,roksana=রোকসানা jakia,zakia,jakeya=জাকিয়া suraiya,suraya=সুরাইয়া shahinur=শাহীনূর
promi=প্রমী priti,prity,preeti=প্রীতি sriti,srity,smriti,smrity=স্মৃতি sristy,sristi,srishti,shristy=সৃষ্টি drishti,dristy,drishty=দৃষ্টি
sraboni,srabony,shraboni=শ্রাবণী mohona,mohana=মোহনা mohua,mahua=মহুয়া ritu=ঋতু ishita=ইশিতা moumita=মৌমিতা susmita,sushmita=সুস্মিতা
puja,pooja=পূজা arpita,orpita=অর্পিতা aditi=অদিতি sneha=স্নেহা jyoti,joti=জ্যোতি payel=পায়েল barsha,borsha=বর্ষা
john=জন peter=পিটার michael=মাইকেল joseph=জোসেফ david=ডেভিড james=জেমস mary=মেরি maria=মারিয়া eva=ইভা lisa=লিসা tina=টিনা prince=প্রিন্স
mubashir,mubasshir,mobasshir=মুবাশশির mobusshar,mobashsher=মোবাশশের fairuz,fairooz=ফাইরুজ akid,aqid=আকিদ muqeet,mukit=মুকিত ryan,rayan,raiyan=রায়ান
fahman=ফাহমান eashan,eshan,ishan=ইশান mymun,maymun=মায়মুন nawroz,nowroz=নওরোজ sadiqua,sadika=সাদিকা unmesh=উন্মেষ shohan,sohan=সোহান mumtaseen=মুমতাসীন
mukaddes,muqaddes=মুকাদ্দেস mojahid,mujahid=মোজাহিদ ramis=রামিস shahan=শাহান shehtaz=শেহতাজ ruslan=রুসলান tasfiq,tasfik=তাসফিক ehsan,ehsaan,ihsan=এহসান
kawshik,koushik,kaushik=কৌশিক turzo,turjo=তূর্য roktim=রক্তিম nairita=নৈরিতা suha=সুহা tajwar=তাজওয়ার mashreka=মাশরেকা shafkat,shafqat=শাফকাত
yasar,yeasir,yasir=ইয়াসির mahbube=মাহবুবে rubab=রুবাব showmik,soumik=সৌমিক christine=ক্রিস্টিন orna=অর্না shukanya=সুকন্যা supto=সুপ্ত mohtasam=মোহতাশাম
majherul,mazharul=মাজহারুল tauhida=তাওহিদা saleque,salek=সালেক ema,emma=এমা sidratul=সিদরাতুল muntaha=মুনতাহা utsha,utso=উৎস sinthia,cynthia=সিন্থিয়া
swati,swaati=স্বাতী tonwi,tonni=তন্বী samantha=সামান্থা orchi=অর্চি rabbir=রাব্বির showrov,shourov,sourov,sourav=সৌরভ ramisha=রামিশা eishika,oishika=ঐশিকা
hridita=হৃদিতা camellia,kamelia=ক্যামেলিয়া nafiya,nafia=নাফিয়া tonoy=তনয় porna=পর্ণা samiha=সামিহা choity,choiti=চৈতী rafid,rafeed=রাফিদ fabiha=ফাবিহা
jannati=জান্নাতি tazammul,tazzammul=তাজাম্মুল mutasim=মুতাসিম saimon,simon=সাইমন homayra=হোমায়রা ishfaq,ishfak=ইশফাক tawkir,toukir=তাওকির
amy=এমি umayma=উমায়মা obonti,abanti=অবন্তী rifah,rifa=রিফা shindhu,sindhu=সিন্ধু lamisha=লামিশা ayat=আয়াত purnota=পূর্ণতা lipu=লিপু
nowrin,nourin,naurin=নওরিন kashfia=কাশফিয়া tanzida,tanjida=তানজিদা tanzina,tanjina=তানজিনা irteza,irteja=ইরতেজা mourin=মৌরিন urmy,urmi=ঊর্মি
tonmona=তন্মনা ruponti=রূপন্তী shuvamoni=শুভমনি rumman=রুম্মান mithela=মিথিলা arkan=আরকান towsif,tousif=তৌসিফ prangon=প্রাঙ্গণ mounota=মৌনতা
annaan,annan=আননান shakira=শাকিরা masoud=মাসুদ chanda=চন্দা rai=রাই
test=টেস্ট demo=ডেমো patient=পেশেন্ট
`;

export const NAME_WORDS: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [, en, bn] of WORDS.matchAll(/([a-z,]+)=([\u0980-\u09ff]+)/g)) {
    for (const w of en.split(",")) if (!map.has(w)) map.set(w, bn.normalize("NFC"));
  }
  return map;
})();
